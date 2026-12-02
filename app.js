const path = require('path');
const express = require('express');
const cors = require('cors');
const cookieParse = require('cookie-parser');
const debug = require('debug')('app:main');
const reqResLogger = require('./app/shared/logging/reqResLogger');
const langMiddleware = require('./app/shared/http/langMiddleware');
const { globalLimiter } = require('./app/shared/http/rateLimiter');
const helmet = require('helmet');
const moment = require('moment-timezone');

const config = require('./app/shared/config/config');
const timeConvertor = require('./app/shared/helpers/timeConvertor');

const logger = require('./app/shared/logging/winstonLogger')('[App]');
const morgan = require('./app/shared/logging/morganLogger');
const prisma = require('./app/shared/prisma/prisma');
const { translateMessage, sendErrorResponse } = require('./app/shared/http/reqHandler');
const AppError = require('./app/shared/errors/AppError');
const { getSwaggerDocs, swaggerUi, swaggerUiOptions } = require('./docs/swagger');
const scheduler = require('./app/jobs');

// ------------------ i18n SETUP ------------------
const i18next = require('i18next');
const Backend = require('i18next-fs-backend');
const i18nextMiddleware = require('i18next-http-middleware');

i18next
    .use(Backend)
    .use(i18nextMiddleware.LanguageDetector)
    .init({
        fallbackLng: 'en',
        preload: ['en', 'hi', 'fr'],
        backend: {
            loadPath: path.join(__dirname, '/locales/{{lng}}.json'),
        },
        detection: {
            order: ['header', 'querystring', 'cookie'],
            caches: false,
        }
    }).then(() => {
    logger.log('info', 'i18next initialized');
});

logger.log('info', 'Winston Logger Initialized');

const app = express();

app.use(helmet({
        strictTransportSecurity: false,  // HTTPS nahi hai abhi
        contentSecurityPolicy: false,    // Swagger + Jade ke liye
}));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ limit: '1mb', extended: false }));
app.use(cors());
app.use(cookieParse());
app.use(langMiddleware);
app.use(morgan);
app.use(globalLimiter);
app.use(reqResLogger);
app.set('trust proxy', 1);

// Coordinate Headers Parsing Middleware (string -> Float)
app.use((req, res, next) => {
    if (req.headers) {
        if (req.headers['latitude'] !== undefined && req.headers['latitude'] !== null && req.headers['latitude'] !== '') {
            const parsedLat = parseFloat(req.headers['latitude']);
            req.headers['latitude'] = Number.isFinite(parsedLat) ? parsedLat : null;
        }
        if (req.headers['longitude'] !== undefined && req.headers['longitude'] !== null && req.headers['longitude'] !== '') {
            const parsedLng = parseFloat(req.headers['longitude']);
            req.headers['longitude'] = Number.isFinite(parsedLng) ? parsedLng : null;
        }
    }
    next();
});

// IP Detection Middleware
app.use((req, res, next) => {
    const forwarded = req.headers['x-forwarded-for'];
    let ipAddress = forwarded
        ? forwarded.split(',')[0].trim()
        : req.headers['x-real-ip'] || req.ip || req.socket.remoteAddress || 'unknown';

    // Remove IPv6 prefix if present
    if (ipAddress.startsWith('::ffff:')) {
        ipAddress = ipAddress.substring(7);
    }

    req.clientIp = ipAddress;
    next();
});

// Set detected language in response header
app.use(i18nextMiddleware.handle(i18next));
app.use((req, res, next) => {
    console.log(`Request Language: ${req.language}`);
    res.setHeader('Content-Language', req.language);
    next();
});

app.use(express.static(path.join(__dirname, 'public')));
app.use('/files', express.static(path.join(__dirname, 'files')));
app.use('/reports', express.static(path.join(__dirname, 'files', 'reports')));


// View engine
app.set('view', path.join(__dirname, 'views'));
app.set('view engine', 'jade');

// Attach Prisma and Date Transformer
app.use((req, res, next) => {
    req.prisma = prisma;
    const originalJson = res.json;
    res.json = function (data) {
        const headerTimezone = req.headers['timezone'] || req.headers['x-timezone'];
        const requestedTimezone = typeof headerTimezone === 'string' ? headerTimezone.trim() : '';
        if (requestedTimezone && moment.tz.zone(requestedTimezone)) {
            req.userTimezone = requestedTimezone;
        }
        const tz = req.userTimezone || 'UTC'; // ✅ dynamic
        const transformedData = timeConvertor.convertDateFields(data, 'UTC', tz);
        if (transformedData && typeof transformedData.message === 'string') {
            transformedData.message = translateMessage(req.lang || req.language || 'en', transformedData.message);
        }
        return originalJson.call(this, transformedData);
    };
    next();
});


// Start all scheduled jobs (uncomment when jobs are ready)
scheduler.startAll?.();


// Routes
require('./app/router')(app);

// Swagger
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(null, swaggerUiOptions));
app.get('/swagger.json', (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.send(getSwaggerDocs(req));
});

// Not Found Handler with logging
app.use((req, res) => {
    logger.warn(`404 Not Found: ${req.originalUrl}`);
    return sendErrorResponse(req, res, AppError.notFound('Not Found'));
});

// Error Handler with i18n
app.use((err, req, res, next) => {
    if (config.isDev) {
        logger.error('💥 Express error:', err);
        debug(err.stack);
    }

    return sendErrorResponse(req, res, err);
});

// Graceful shutdown & error listeners
process.on('unhandledRejection', (reason, promise) => {
    logger.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

process.on('uncaughtException', (err) => {
    logger.error('Uncaught Exception thrown:', err);
    process.exit(1);
});

module.exports = app;
