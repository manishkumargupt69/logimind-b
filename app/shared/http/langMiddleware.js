module.exports = (req, res, next) => {
    // Priority: user preference > cookie > accept-language header > default 'en'
    req.lang =
        req.user?.defaultLanguage ||
        req.cookies?.lang ||
        req.headers['accept-language']?.split(',')[0]?.slice(0, 2)?.toLowerCase() ||
        'en';
    next();
};