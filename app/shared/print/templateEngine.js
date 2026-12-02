const Handlebars = require('handlebars');
const fs = require('fs');
const path = require('path');

const TEMPLATES_DIR = path.join(__dirname, 'templates');

// Cache compiled templates in production
const cache = {};

// ─────────────────────────────────────────────────────────────────────────────
// Internal utils
// ─────────────────────────────────────────────────────────────────────────────

const isEmpty = (v) => v === null || v === undefined || v === '';

// ─────────────────────────────────────────────────────────────────────────────
// 1. LOGIC helpers
// ─────────────────────────────────────────────────────────────────────────────

Handlebars.registerHelper('eq',  (a, b) => a === b);
Handlebars.registerHelper('ne',  (a, b) => a !== b);
Handlebars.registerHelper('gt',  (a, b) => a > b);
Handlebars.registerHelper('gte', (a, b) => a >= b);
Handlebars.registerHelper('lt',  (a, b) => a < b);
Handlebars.registerHelper('lte', (a, b) => a <= b);
Handlebars.registerHelper('or',  (a, b) => a || b);
Handlebars.registerHelper('and', (a, b) => a && b);
Handlebars.registerHelper('not', (a) => !a);

// ─────────────────────────────────────────────────────────────────────────────
// 2. VALUE / DEFAULT helpers
// ─────────────────────────────────────────────────────────────────────────────

// {{default value "fallback"}} — use fallback when value is null/undefined/''
Handlebars.registerHelper('default', (value, fallback) =>
    isEmpty(value) ? fallback : value
);

// {{coalesce a b c}} — returns first non-empty value among all args
Handlebars.registerHelper('coalesce', (...args) => {
    const opts = args.pop(); // Handlebars options object
    return args.find((v) => !isEmpty(v)) ?? '';
});

// {{dash value}} — returns value or "—" when empty (common in print tables)
Handlebars.registerHelper('dash', (value) => isEmpty(value) ? '—' : value);

// ─────────────────────────────────────────────────────────────────────────────
// 3. STRING helpers
// ─────────────────────────────────────────────────────────────────────────────

Handlebars.registerHelper('upper',  (v) => isEmpty(v) ? '' : String(v).toUpperCase());
Handlebars.registerHelper('lower',  (v) => isEmpty(v) ? '' : String(v).toLowerCase());
Handlebars.registerHelper('trim',   (v) => isEmpty(v) ? '' : String(v).trim());

// {{concat a b c ...}} — joins all args into one string
Handlebars.registerHelper('concat', (...args) => {
    args.pop(); // remove Handlebars options
    return args.filter((v) => !isEmpty(v)).join('');
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. NUMBER helpers
// ─────────────────────────────────────────────────────────────────────────────

// {{formatNumber value 2}} — fixed-decimal string, e.g. "1234.50"
Handlebars.registerHelper('formatNumber', (value, decimals) => {
    if (isEmpty(value)) return '';
    const d = typeof decimals === 'number' ? decimals : 2;
    return Number(value).toFixed(d);
});

// {{currency value}} — Indian locale currency string, e.g. "₹1,23,456.00"
Handlebars.registerHelper('currency', (value) => {
    if (isEmpty(value)) return '';
    return Number(value).toLocaleString('en-IN', {
        style: 'currency', currency: 'INR', minimumFractionDigits: 2,
    });
});

// {{inr value}} — plain Indian-formatted number without symbol, e.g. "1,23,456.00"
Handlebars.registerHelper('inr', (value) => {
    if (isEmpty(value)) return '';
    return Number(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
});

// {{inc value}} / {{dec value}} — ±1, useful for 1-based loop indices
Handlebars.registerHelper('inc', (v) => Number(v) + 1);
Handlebars.registerHelper('dec', (v) => Number(v) - 1);

// {{add a b}} / {{subtract a b}} / {{multiply a b}}
Handlebars.registerHelper('add',      (a, b) => Number(a) + Number(b));
Handlebars.registerHelper('subtract', (a, b) => Number(a) - Number(b));
Handlebars.registerHelper('multiply', (a, b) => Number(a) * Number(b));

// ─────────────────────────────────────────────────────────────────────────────
// 5. DATE helpers
// ─────────────────────────────────────────────────────────────────────────────

/*
  Supported formats:
    'date'      → "26 Jun 2026"
    'datetime'  → "26 Jun 2026, 14:30"
    'time'      → "14:30"
    'short'     → "26/06/2026"
    (default)   → "26 Jun 2026"
*/
Handlebars.registerHelper('formatDate', (value, format) => {
    if (isEmpty(value)) return '';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '';

    switch (format) {
        case 'datetime':
            return d.toLocaleString('en-IN', {
                day: '2-digit', month: 'short', year: 'numeric',
                hour: '2-digit', minute: '2-digit', hour12: false,
            });
        case 'time':
            return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false });
        case 'short':
            return d.toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' });
        default: // 'date'
            return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    }
});

// {{date value}} — alias for formatDate with default 'date' format
Handlebars.registerHelper('date', (value) => {
    if (isEmpty(value)) return '';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. ARRAY helpers
// ─────────────────────────────────────────────────────────────────────────────

// {{sum items "fieldName"}} — sum a numeric field across an array
Handlebars.registerHelper('sum', (arr, field) => {
    if (!Array.isArray(arr)) return 0;
    return arr.reduce((acc, item) => acc + (Number(item[field]) || 0), 0);
});

// {{first items}} / {{last items}} — first or last element
Handlebars.registerHelper('first', (arr) => (Array.isArray(arr) ? arr[0] : null));
Handlebars.registerHelper('last',  (arr) => (Array.isArray(arr) ? arr[arr.length - 1] : null));

// {{emptyRows n}} — produces an array of length n (for blank table rows)
Handlebars.registerHelper('emptyRows', (n) => Array.from({ length: Number(n) || 0 }));

// ─────────────────────────────────────────────────────────────────────────────
// 7. PRINT / UI helpers
// ─────────────────────────────────────────────────────────────────────────────

// {{checked bool}} — returns 'checked' CSS class when truthy
Handlebars.registerHelper('checked', (v) => v ? 'checked' : '');

// {{yesNo bool}} — "Yes" / "No"
Handlebars.registerHelper('yesNo', (v) => v ? 'Yes' : 'No');

// {{debug value}} — safe JSON dump (dev only, wrap in {{#if isDev}})
Handlebars.registerHelper('debug', (value) =>
    new Handlebars.SafeString(`<pre style="font-size:9px;color:red;">${JSON.stringify(value, null, 2)}</pre>`)
);

// ── Renderer ───────────────────────────────────────────────────────────────

/**
 * Render a .hbs template with data and return HTML string.
 * @param {string} templateName  - filename without .hbs extension
 * @param {object} data          - data to inject into template
 * @returns {string} rendered HTML
 */

const renderTemplate = (templateName, data = {}) => {
    const templatePath = path.join(TEMPLATES_DIR, `${templateName}.hbs`);

    if (!fs.existsSync(templatePath)) {
        throw new Error(`Print template '${templateName}' not found`);
    }

    if (!cache[templateName] || process.env.NODE_ENV !== 'production') {
        const source = fs.readFileSync(templatePath, 'utf8');
        cache[templateName] = Handlebars.compile(source);
    }

    return cache[templateName](data);
};

/**
 * Common helper — render a template and return a raw-HTML response object.
 * Use this in any controller: `return renderPrint('templateName', data)`
 * @param {string} templateName
 * @param {object} data
 * @returns {{ __rawHtml: string }}
 */
const renderPrint = (templateName, data = {}) => ({
    __rawHtml: renderTemplate(templateName, data),
});

module.exports = { renderTemplate, renderPrint };
