const HTML_ENTITY_MAP = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' ',
};

function decodeHtmlEntities(value) {
    return value.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, entity) => {
        if (entity[0] === '#') {
            const isHex = entity[1]?.toLowerCase() === 'x';
            const code = parseInt(entity.slice(isHex ? 2 : 1), isHex ? 16 : 10);
            return Number.isFinite(code) ? String.fromCharCode(code) : match;
        }

        return HTML_ENTITY_MAP[entity.toLowerCase()] ?? match;
    });
}

function stripHtmlToText(value) {
    let text = decodeHtmlEntities(value);

    text = text
        .replace(/<\s*br\s*\/?>/gi, '\n')
        .replace(/<\/\s*(p|div|li|tr|h[1-6])\s*>/gi, '\n')
        .replace(/<[^>]*>/g, '')
        .replace(/\u00a0/g, ' ')
        .replace(/[ \t]+/g, ' ')
        .replace(/\s*\n\s*/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();

    return text;
}

function formatReportValue(value) {
    if (typeof value !== 'string') return value;

    const hasHtmlOrEntity = /<[^>]+>|&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/.test(value);
    if (!hasHtmlOrEntity) return value.trim();

    return stripHtmlToText(value);
}

module.exports = {
    formatReportValue,
};
