const moment = require('moment-timezone');
const logger = require('../logging/winstonLogger')('[TimeConvertor]');
const TIMEZONE_AWARE_DATE_REGEX = /(?:T|\s)\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
const NAIVE_DATE_FORMATS = [
    'YYYY-MM-DD HH:mm:ss.SSS',
    'YYYY-MM-DD HH:mm:ss',
    'YYYY-MM-DDTHH:mm:ss.SSS',
    'YYYY-MM-DDTHH:mm:ss',
];

// Helper function to convert date to the specified timezone and format it
const convertDateToTimezone = (date, fromTimezone = 'UTC', toTimezone = 'UTC') => {
    let momentObj;

    if (date instanceof Date) {
        momentObj = moment(date);
    } else if (typeof date === 'string' && TIMEZONE_AWARE_DATE_REGEX.test(date)) {
        momentObj = moment.parseZone(date);
    } else if (typeof date === 'string') {
        momentObj = moment.tz(date, NAIVE_DATE_FORMATS, true, fromTimezone);
    } else {
        return date;
    }

    if (!momentObj.isValid()) {
        logger.warn(`Invalid date format: ${date}`);
        return 'Invalid date';
    }

    // Convert the valid moment object to the target timezone and format it
    try {
        return momentObj.tz(toTimezone).format('YYYY-MM-DD HH:mm:ss');
    } catch (error) {
        logger.error(`Error converting date ${date} to timezone ${toTimezone}: ${error.message}`);
        return 'Invalid date';
    }
};

const STRICT_DATE_STRING_REGEX = /^\s*\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?\s*$/;

const convertDateFields = (data, fromTimezone, toTimezone) => {
    if (!data) return data;

    // If data is an array, recursively process each element
    if (Array.isArray(data)) {
        return data.map(item => convertDateFields(item, fromTimezone, toTimezone));
    }

    // If data is an object, process each key-value pair
    if (typeof data === 'object') {
        return Object.fromEntries(
            Object.entries(data).map(([key, value]) => {
                if (value instanceof Date) {
                    return [key, convertDateToTimezone(value, fromTimezone, toTimezone)];
                }

                if (typeof value === 'string' && STRICT_DATE_STRING_REGEX.test(value)) {
                    const formattedDate = convertDateToTimezone(value.trim(), fromTimezone, toTimezone);
                    if (formattedDate === 'Invalid date') {
                        logger.warn(`Invalid date format: ${value}`);
                        return [key, value];
                    }
                    return [key, formattedDate];
                }

                // If the value is a nested object, recursively process it
                if (typeof value === 'object') {
                    return [key, convertDateFields(value, fromTimezone, toTimezone)];
                }

                // Return the value as-is if it's not a Date or date string
                return [key, value];
            })
        );
    }

    // Return the data as-is if it's neither an array nor an object
    return data;
};

module.exports = { convertDateFields };

