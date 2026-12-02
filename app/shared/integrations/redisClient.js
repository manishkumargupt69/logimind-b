const { createClient } = require('redis');
const config = require('../config/config');
const logger = require('../logging/winstonLogger')('[RedisClient]');

// Circuit-breaker state — prevents log spam when Redis is unreachable.
// After a failed connect, no retry is attempted for BACKOFF_MS milliseconds.
const BACKOFF_MS = 30_000; // 30 seconds between reconnect attempts

let clientInstance = null;
let connectPromise = null;
let circuitOpenAt = null; // timestamp of last failure

function isRedisConfigured() {
    return Boolean(config.redisUrl);
}

function isCircuitOpen() {
    if (!circuitOpenAt) return false;
    if (Date.now() - circuitOpenAt < BACKOFF_MS) return true;
    // Backoff expired — allow one fresh attempt
    circuitOpenAt = null;
    clientInstance = null;
    return false;
}

function getClient() {
    if (!isRedisConfigured()) return null;
    if (isCircuitOpen()) return null;

    if (!clientInstance) {
        clientInstance = createClient({
            url: config.redisUrl,
            socket: {
                reconnectStrategy: false, // no auto-retry; we handle it via circuit-breaker
                connectTimeout: 3000,
            },
        });

        clientInstance.on('error', (error) => {
            // Suppress duplicate error logs — one log per failure burst is enough
            if (!circuitOpenAt) {
                logger.error(`Redis client error: ${error.message}`);
            }
        });

        clientInstance.on('ready', () => {
            circuitOpenAt = null;
            logger.info('Redis client connected');
        });
    }

    return clientInstance;
}

async function ensureConnected() {
    const client = getClient();
    if (!client) return null;

    if (client.isReady) return client;

    if (!connectPromise) {
        connectPromise = client.connect()
            .catch((error) => {
                logger.error(`Redis connect failed: ${error.message} — retrying in ${BACKOFF_MS / 1000}s`);
                // Open the circuit: suppress all retries for BACKOFF_MS
                circuitOpenAt = Date.now();
                clientInstance = null;
                return null;
            })
            .finally(() => {
                connectPromise = null;
            });
    }

    await connectPromise;
    return clientInstance?.isReady ? clientInstance : null;
}

async function getJson(key) {
    const client = await ensureConnected();
    if (!client) {
        return null;
    }

    try {
        const value = await client.get(key);
        return value ? JSON.parse(value) : null;
    } catch (error) {
        logger.error(`Redis GET failed for key ${key}: ${error.message}`);
        return null;
    }
}

async function setJson(key, value, ttlSeconds = null) {
    const client = await ensureConnected();
    if (!client) {
        return false;
    }

    try {
        const serialized = JSON.stringify(value);
        if (ttlSeconds && ttlSeconds > 0) {
            await client.set(key, serialized, { EX: ttlSeconds });
        } else {
            await client.set(key, serialized);
        }
        return true;
    } catch (error) {
        logger.error(`Redis SET failed for key ${key}: ${error.message}`);
        return false;
    }
}

async function delKey(key) {
    const client = await ensureConnected();
    if (!client) {
        return false;
    }

    try {
        await client.del(key);
        return true;
    } catch (error) {
        logger.error(`Redis DEL failed for key ${key}: ${error.message}`);
        return false;
    }
}

module.exports = {
    isRedisConfigured,
    ensureConnected,
    getJson,
    setJson,
    delKey,
};