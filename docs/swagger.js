const swaggerJsDoc = require('swagger-jsdoc');
const swaggerUi = require('swagger-ui-express');

const normalizeBasePath = (value = '') => {
    if (!value) return '';
    const trimmed = String(value).trim().replace(/\/+$/, '');
    if (!trimmed) return '';
    return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
};

const resolveBasePath = (req) => {
    const forwardedPrefix = req?.headers?.['x-forwarded-prefix'];
    const configuredBasePath = process.env.SWAGGER_BASE_PATH || process.env.API_BASE_PATH;

    if (forwardedPrefix) {
        return normalizeBasePath(forwardedPrefix);
    }

    if (configuredBasePath) {
        return normalizeBasePath(configuredBasePath);
    }

    const env = process.env.NODE_ENV;
    if (env === 'local' || !env) {
        return '';
    }

    return '/api';
};

const getServerUrl = (req) => {
    if (req) {
        const forwardedProto = req.headers['x-forwarded-proto'];
        const protocol = forwardedProto || req.protocol || 'http';
        const host = req.get('host');
        const basePath = resolveBasePath(req);

        if (host) {
            return `${protocol}://${host}${basePath}`;
        }
    }

    const env = process.env.NODE_ENV;
    const basePath = resolveBasePath();

    if (env === 'local' || !env) return 'http://localhost:5012';
    if (env === 'development') return `http://dev.loginetra.com${basePath}`;
    if (env === 'staging') return `http://staging.loginetra.com${basePath}`;
    return `http://loginetra.com${basePath}`;
};

const buildSwaggerOptions = (req) => ({
    definition: {
        openapi: '3.0.0',
        info: {
            title: 'Innolabs API',
            version: '1.0.0',
            description: 'API documentation for Innolabs',
        },
        servers: [
            {
                url: getServerUrl(req),
                description: 'Current Environment',
            },
        ],
        components: {
            securitySchemes: {
                TokenAuth: {
                    type: 'apiKey',
                    in: 'header',
                    name: 'Authorization',
                    description: 'Enter your token directly, no "Bearer " prefix needed',
                },
                CompanyHeader: {
                    type: 'apiKey',
                    in: 'header',
                    name: 'company',
                    description: 'Enter your company code or ID here, for example: Jivonex',
                },
                RoleHeader: {
                    type: 'apiKey',
                    in: 'header',
                    name: 'role',
                    description: 'Enter the active role ID here when the API requires role-scoped access.',
                },
                BranchHeader: {
                    type: 'apiKey',
                    in: 'header',
                    name: 'branch',
                    description: 'Enter the active branch ID here when the API requires branch-scoped access.',
                },
            },
        },
        security: [
            {
                TokenAuth: [],
                CompanyHeader: [],
                RoleHeader: [],
                BranchHeader: [],
            },
        ],
    },
    apis: ['./app/**/*.js'],
});

const swaggerUiOptions = {
    swaggerOptions: {
        defaultModelsExpandDepth: -1,
        url: '/swagger.json',
        tagsSorter: 'alpha',
        operationsSorter: 'alpha',
    },
};

const sortObjectKeysAlphabetically = (obj = {}) =>
    Object.fromEntries(
        Object.keys(obj)
            .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
            .map((key) => [key, obj[key]])
    );

const getSwaggerDocs = (req) => {
    const spec = swaggerJsDoc(buildSwaggerOptions(req));

    if (Array.isArray(spec.tags)) {
        spec.tags.sort((a, b) => (a?.name || '').localeCompare(b?.name || '', undefined, { sensitivity: 'base' }));
    }

    if (spec.paths) {
        spec.paths = sortObjectKeysAlphabetically(spec.paths);
    }

    if (spec.components?.schemas) {
        spec.components.schemas = sortObjectKeysAlphabetically(spec.components.schemas);
    }

    return spec;
};

module.exports = { getSwaggerDocs, swaggerUi, swaggerUiOptions };
