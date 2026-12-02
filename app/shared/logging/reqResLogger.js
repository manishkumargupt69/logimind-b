const createLogger = require('../logging/winstonLogger');
const logger = createLogger('[ReqRes]');

const IS_DEV = process.env.NODE_ENV === 'development';

// Sensitive fields jo mask honge
const MASKED_FIELDS = ['password', 'pwdHash', 'mpin', 'otp', 'token', 'authorization'];

const maskSensitive = (obj) => {
    if (!obj || typeof obj !== 'object') return obj;
    const masked = Array.isArray(obj) ? [...obj] : { ...obj };
    for (const key of Object.keys(masked)) {
        if (MASKED_FIELDS.some(f => key.toLowerCase().includes(f))) {
            masked[key] = '***';
        } else if (typeof masked[key] === 'object') {
            masked[key] = maskSensitive(masked[key]);
        }
    }
    return masked;
};

const reqResLogger = (req, res, next) => {
    if (!IS_DEV) return next();

    const start  = Date.now();
    const reqId  = Math.random().toString(36).substring(2, 8).toUpperCase();
    const prefix = `[${reqId}] ${req.method} ${req.originalUrl}`;

    // ── REQUEST LOG ──────────────────────────────────────────
    const reqLog = {
        headers: {
            'content-type':    req.headers['content-type'],
            'accept-language': req.headers['accept-language'],
            'company':         req.headers['company'],
            'authorization':   req.headers['authorization'] ? '***' : undefined,
        },
        ...(req.params && Object.keys(req.params).length && { params: req.params }),
        ...(req.query  && Object.keys(req.query).length  && { query:  req.query  }),
        ...(req.body   && Object.keys(req.body).length   && { body:   maskSensitive(req.body) }),
    };

    logger.debug(`\n┌─ REQUEST  ${prefix}\n${JSON.stringify(reqLog, null, 2)}`);

    // ── INTERCEPT res.json ───────────────────────────────────
    // Note: date-transformer bhi res.json override karta hai
    // Isliye originalJson ko chain karo, replace mat karo
    const _originalJson = res.json.bind(res);

    res.json = function (data) {
        const duration = Date.now() - start;
        const status   = res.statusCode;
        const icon     = status >= 400 ? '✗' : '✓';

        // Response body ko truncate karo agar bahut bada ho
        let resBody = data;
        try {
            const str = JSON.stringify(data);
            if (str.length > 5000) {
                resBody = { __truncated: true, size: str.length, preview: JSON.parse(str.substring(0, 500)) };
            }
        } catch (_) {}

        logger.debug(`\n└─ RESPONSE ${icon} ${prefix} → ${status} (${duration}ms)\n${JSON.stringify(resBody, null, 2)}`);

        return _originalJson(data);
    };

    next();
};

module.exports = reqResLogger;