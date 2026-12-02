require('dotenv').config();

const app = require('../app');
const debug = require('debug')('run:init');
const http = require('http');
const logger = require('../app/shared/logging/winstonLogger')('[run]');
const redisClient = require('../app/shared/integrations/redisClient');
const prisma = require('../app/shared/prisma/prisma');
const scheduler = require('../app/jobs');

const shouldRunHttpServer = process.env.RUN_HTTP_SERVER !== 'false';
const shouldWarmDmmfOnStartup = process.env.WARM_DMMF_ON_STARTUP === 'true';

function normalizePort(param) {
    const port = parseInt(param, 10);

    if (isNaN(port)) return param;
    if (port >= 0) return port;
    return false;
}

const port = normalizePort(process.env.PORT || 5012);
app.set('port', port);
let server = null;

if (shouldRunHttpServer) {
    server = http.createServer(app);

    // Start the server
    server.listen(port, async () => {
        try {
            await prisma.$connect();
            console.log(`🚀 Database connection successfully.`);
            console.log(`🌐 Server listening at: http://localhost:${port}`);
        } catch (error) {
            console.error('❌ Database connection failed:', error);
        }

        // Optional DMMF warmup. Keep disabled by default to reduce PM2 boot memory.
        if (shouldWarmDmmfOnStartup) {
            const { loadModels } = require('../app/shared/helpers/dmmfHelper');
            loadModels()
                .then(() => console.log('DMMF schema cache warmed up'))
                .catch(err => console.warn(`DMMF warmup failed: ${err.message}`));
        }

        // Redis startup health check
        if (redisClient.isRedisConfigured()) {
            try {
                const rc = await redisClient.ensureConnected();
                if (rc) {
                    const pong = await rc.ping();
                    console.log(`🟢 Redis connected (${pong}) — auth cache enabled`);
                } else {
                    console.warn('🔴 Redis configured but connection failed — running without auth cache');
                }
            } catch (redisErr) {
                console.warn(`🔴 Redis check error: ${redisErr.message} — running without auth cache`);
            }
        } else {
            console.log('⚪ Redis not configured (REDIS_URL unset) — auth cache disabled');
        }
    });

    server.on('error', onError);
    server.on('listening', onListening);
} else {
    console.log('HTTP server startup skipped');
}

// ── Graceful shutdown ─────────────────────────────────────────────────────────
// PM2 sends SIGINT on `pm2 reload` (cluster) and SIGTERM on `pm2 stop/restart`.
// We stop accepting new connections, wait for in-flight requests to finish,
// then cleanly close DB and Redis before exiting.
const GRACEFUL_SHUTDOWN_TIMEOUT_MS = 15_000;

async function shutdown(signal) {
    console.log(`\n⏳ ${signal} received — starting graceful shutdown...`);

    const forceExit = setTimeout(() => {
        console.error('❌ Graceful shutdown timed out — forcing exit');
        process.exit(1);
    }, GRACEFUL_SHUTDOWN_TIMEOUT_MS);
    forceExit.unref();

    try {
        scheduler.stopAll();
        console.log('✅ Cron jobs stopped');

        if (server) {
            await new Promise((resolve, reject) => {
                server.close((err) => (err ? reject(err) : resolve()));
            });
            console.log('✅ HTTP server closed');
        }

        await prisma.$disconnect();
        console.log('✅ Database disconnected');
    } catch (err) {
        console.error('⚠️  Error during shutdown:', err.message);
    } finally {
        console.log('👋 Process exiting');
        process.exit(0);
    }
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT',  () => shutdown('SIGINT'));

function onError(error) {
    console.error(error);
    if (error.syscall !== 'listen') {
        throw error;
    }

    const bind = typeof port === 'string' ? 'Pipe ' + port : 'Port ' + port;

    switch (error.code) {
        case 'EACCES':
            logger.error(bind + 'require elevate privilege');
            process.exit(1);
            break;
        case 'EADDRINUSE':
            logger.error(bind + 'is already in use');
            process.exit(1);
            break;
        default:
            throw error;
    }
}

function onListening() {
    if (!server) {
        return;
    }
    const addr = server.address();
    console.log('server running on ', addr);
    const bind = typeof addr !== 'string' ? 'pipe ' + addr : 'port ' + addr.port;
    debug(`Listening on ${bind}`);
}
