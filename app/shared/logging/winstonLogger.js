const winston = require('winston');

const levels = {
    error: 0,
    info: 1,
    warn: 2,
    fatal: 3,
    debug: 4
};

const level = () => {
    const isDev = process.env.NODE_ENV === 'development';
    return isDev ? 'debug' : 'warn';
};

const colors = {
    error: 'red',
    info: 'green',
    warn: 'yellow',
    fatal: 'yellow',
    debug: 'blue'
};

winston.addColors(colors);

const format = winston.format.combine(
    winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    winston.format.colorize({ all: true }),
    winston.format.printf((info) => {
        const service = info.service ? `[${info.service}]` : '';
        return `${info.timestamp} ${service} ${info.level}: ${info.message}`;
    }),
);

const isDev = process.env.NODE_ENV === 'development';

const transports = isDev
    ? [new winston.transports.Console()]
    : [
        new winston.transports.Console(),
        new winston.transports.File({
            filename: './logs/error.log',
            level: 'error',
            maxsize: 10 * 1024 * 1024,  // 10 MB per file
            maxFiles: 3,
        }),
        new winston.transports.File({
            filename: './logs/all.log',
            level: 'warn',
            maxsize: 20 * 1024 * 1024,  // 20 MB per file
            maxFiles: 5,
        }),
    ];

const baseLogger = winston.createLogger({
    level: level(),
    levels,
    format,
    transports,
});

const createLogger = (service) => {
    return baseLogger.child({ service });
};

module.exports = createLogger;
module.exports.logger = createLogger('Default');
