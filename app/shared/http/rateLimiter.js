const rateLimit = require('express-rate-limit');

const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // fix: 15 minutes to match the message
    max: 50,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        status: 'error',
        message: 'Too many attempts, please try again after 15 minutes.'
    }
})

// 🟡 General API — loose limit (normal usage protection)
const globalLimiter = rateLimit({
    windowMs: 60 * 1000,  // 1 minute
    max: 200,              // max 200 requests per IP
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        status: 'error',
        message: 'Too many requests, please slow down.'
    }
});

// 🟡 File upload — separate limit
const uploadLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 20,
    message: {
        status: 'error',
        message: 'Too many upload requests.'
    }
});

module.exports = { authLimiter, globalLimiter, uploadLimiter };