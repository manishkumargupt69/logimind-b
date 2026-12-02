'use strict';

const commonUtil = require('../../../../shared/helpers/commonUtil');

function isBlank(value) {
    return value === undefined || value === null || value === '';
}

function normalizeKey(value) {
    return isBlank(value)
        ? null
        : String(value).trim().toLowerCase();
}

function collectKeys(rows, field) {
    return Array.from(
        new Set(
            (rows || [])
                .map((row) => row?.data ? row.data[field] : row[field])
                .filter((value) => !isBlank(value))
                .map((value) => String(value).trim())
        )
    );
}


async function buildDriverBusinessCache(rows, context, prisma) {
    const clientId = context.clientId;
    const companyId = context.companyId;
    const mobiles = collectKeys(rows, "mobile");
    const emails = collectKeys(rows, "email");
    const passports = collectKeys(rows, "passportNumber");
    const licenses = collectKeys(rows, "licenseNumber");
    const permCities = collectKeys(rows, "permCity");
    const tempCities = collectKeys(rows, "tempCity");

    const orConditions = [
        ...(mobiles.length ? [{ mobile: { in: mobiles } }] : []),
        ...(emails.length ? [{ email: { in: emails } }] : []),
        ...(passports.length ? [{ passportNumber: { in: passports } }] : []),
        ...(licenses.length ? [{ licenseNumber: { in: licenses } }] : []),
    ];

    const existingDrivers = orConditions.length
        ? await prisma.MST_FLT_Driver.findMany({
            where: {
                ...(clientId ? { clientId } : {}),
                ...(companyId ? { companyId } : {}),
                OR: orConditions,
            },
            select: {
                mobile: true,
                email: true,
                passportNumber: true,
                licenseNumber: true,
            },
        })
        : [];

    const citiesList = Array.from(new Set([...permCities, ...tempCities]));
    const postalCodes = citiesList.length
        ? await prisma.MST_OPS_GEO_PostalCode_Area.findMany({
            where: {
                postalCode: {
                    city: {
                        name: {
                            in: citiesList,
                        },
                    },
                },
            },
            select: {
                code: true,
                postalCode: {
                    select: {
                        city: {
                            select: {
                                name: true,
                            },
                        },
                    },
                },
            },
        })
        : [];


    const existingMobileMap = new Map();
    const existingEmailMap = new Map();
    const existingPassportMap = new Map();
    const existingLicenseMap = new Map();
    const cityPostalMap = new Map();

    existingDrivers.forEach(driver => {

        if (driver.mobile)
            existingMobileMap.set(normalizeKey(driver.mobile), driver);

        if (driver.email)
            existingEmailMap.set(normalizeKey(driver.email), driver);

        if (driver.passportNumber)
            existingPassportMap.set(normalizeKey(driver.passportNumber), driver);
        if (driver.licenseNumber) {
            existingLicenseMap.set(normalizeKey(driver.licenseNumber),
                driver.licenseNumber
            );
        }


    });
    postalCodes.forEach((p) => {

        const city = normalizeKey(
            p.postalCode?.city?.name
        );
        if (!city) return;

        if (!cityPostalMap.has(city)) {
            cityPostalMap.set(city, new Set());
        }

        cityPostalMap
            .get(city)
            .add(String(p.code).trim());

    });



    return {
        existingMobileMap,
        existingEmailMap,
        existingPassportMap,
        existingLicenseMap,
        cityPostalMap
    };
}

function validateDriverBusinessPayload(data, cache) {

    const payload = { ...data };
    const errors = [];

    if (
        payload.mobile &&
        cache.existingMobileMap.has(normalizeKey(payload.mobile))
    ) {
        errors.push(`Mobile "${payload.mobile}" already exists.`);
    }

    if (
        payload.email &&
        cache.existingEmailMap.has(normalizeKey(payload.email))
    ) {
        errors.push(`Email "${payload.email}" already exists.`);
    }

    if (
        payload.passportNumber &&
        cache.existingPassportMap.has(normalizeKey(payload.passportNumber))
    ) {
        errors.push(`Passport Number "${payload.passportNumber}" already exists.`);
    }

    const existingLicense =
        cache?.existingLicenseMap?.get(
            normalizeKey(payload.licenseNumber)
        );

    if (existingLicense) {
        errors.push(
            `License Number "${payload.licenseNumber}" already exists in the system`
        );
    }

    const allowedStatus = [
        "single",
        "married",
        "divorced",
        "widowed"
    ];

    if (
        payload.maritalStatusId &&
        !allowedStatus.includes(normalizeKey(payload.maritalStatusId))
    ) {
        errors.push(
            "Marital Status must be Single, Married, Divorced or Widowed."
        );
    }
    if (payload.permCity && payload.permPincode) {

        const validCodes =
            cache.cityPostalMap.get(
                normalizeKey(payload.permCity)
            );
        if (!validCodes) {
            errors.push(
                `City "${payload.permCity}" does not have any Postal Code configured.`
            );
        } else if (
            !validCodes.has(String(payload.permPincode).trim())
        ) {
            errors.push(
                `Postal Code "${payload.permPincode}" is incorrect for City "${payload.permCity}".`
            );
        }


    }

    if (payload.tempCity && payload.tempPincode) {

        const validCodes =
            cache.cityPostalMap.get(
                normalizeKey(payload.tempCity)
            );

        if (!validCodes) {
            errors.push(
                `City "${payload.tempCity}" does not have any Postal Code configured.`
            );
        } else if (
            !validCodes.has(String(payload.tempPincode).trim())
        ) {
            errors.push(
                `Postal Code "${payload.tempPincode}" is incorrect for City "${payload.tempCity}".`
            );
        }
    }

    return {
        errors,
        payload
    };
}

async function validateDriverBusinessRows(rows, context, prisma) {

    const cache = await buildDriverBusinessCache(rows,context,prisma);

    const seenMobile = new Set();
    const duplicateMobile = new Set();

    const seenEmail = new Set();
    const duplicateEmail = new Set();

    const seenPassport = new Set();
    const duplicatePassport = new Set();

    const seenLicenses = new Set();
    const duplicateLicenses = new Set();

    rows.forEach(({ data }) => {

        if (data.mobile) {

            const key = normalizeKey(data.mobile);

            if (seenMobile.has(key))
                duplicateMobile.add(key);

            seenMobile.add(key);
        }

        if (data.email) {

            const key = normalizeKey(data.email);

            if (seenEmail.has(key))
                duplicateEmail.add(key);

            seenEmail.add(key);
        }

        if (data.passportNumber) {

            const key = normalizeKey(data.passportNumber);

            if (seenPassport.has(key))
                duplicatePassport.add(key);

            seenPassport.add(key);
        }

        if (data.licenseNumber) {

            const key = normalizeKey(data.licenseNumber);

            if (seenLicenses.has(key))
                duplicateLicenses.add(key);

            seenLicenses.add(key);
        }

    });

    const results = [];
    const defaultStatus = await prisma.MST_GBL_GeneralCode.findFirst({
        where: {
            codeType: "DriverStatus",
            codeValue: "Available",
        },
        select: { id: true }
    });

    const firstCode = await commonUtil.autoGenerateCode(
            "MST_FLT_Driver",
            "DRIVER",
            "code",
            context.clientId,
            context.companyId
        );

    const match = firstCode.match(/^(.*?)(\d+)$/); //regex to check the where the code generated is matching to the pattern

    if (!match) {
        throw new Error(`Invalid generated driver code: ${firstCode}`);
    }

    const codePrefix = match[1];
    let nextCodeNumber = parseInt(match[2], 10);

    for (const row of rows) {

        const { payload, errors } = validateDriverBusinessPayload(row.data,cache);

        if (payload.mobile && duplicateMobile.has(normalizeKey(payload.mobile))) {
            errors.push("Duplicate Mobile found in upload file.");
        }

        if (payload.email &&duplicateEmail.has(normalizeKey(payload.email))) {
            errors.push("Duplicate Email found in upload file.");
        }

        if (payload.passportNumber &&duplicatePassport.has(normalizeKey(payload.passportNumber))) {
            errors.push("Duplicate Passport Number found in upload file.");
        }

        if (payload.licenseNumber && duplicateLicenses.has(normalizeKey(payload.licenseNumber))) {
            errors.push("Duplicate License Number found in upload file.");
        }

        payload.code = `${codePrefix}${String(nextCodeNumber).padStart(3, '0')}`;

        nextCodeNumber++;

        payload.nameCode = `${payload.name} (${payload.code})`;

        if (!defaultStatus) {
            errors.push("Driver status 'Available' not found.");
        } else {
            payload.statusId = defaultStatus.id;
        }

        if (payload.licenseIssueDate) {
            const issueDate = new Date(payload.licenseIssueDate);

            if (!isNaN(issueDate.getTime())) {
                payload.licenseIssueDate = issueDate.toISOString();
            }
        }

        if (payload.licenseValidTill) {
            const validTill =new Date(payload.licenseValidTill);
        
            if (!isNaN(validTill.getTime())) {
                payload.licenseValidTill = validTill.toISOString();
            }
        }

        if (payload.dateOfBirth) {
            const dob =new Date(payload.dateOfBirth);
            if (!isNaN(dob.getTime())) {
                payload.dateOfBirth = dob.toISOString();
            }
        }

        if (payload.dateOfJoining) {
            const doj = new Date(payload.dateOfJoining);

            if (!isNaN(doj.getTime())) {
                payload.dateOfJoining = doj.toISOString();
            }
        }

        results.push({
            rowIndex: row.rowIndex,
            errors,
            proceedData:errors.length? null: payload
        });
    }

    return results;
}

module.exports = {
    buildDriverBusinessCache,
    validateDriverBusinessPayload,
    validateDriverBusinessRows
};