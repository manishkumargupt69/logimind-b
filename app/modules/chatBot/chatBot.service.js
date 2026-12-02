const got = require('got');
const { randomUUID, createHash } = require('crypto');
const chatBotRepository = require('./chatBot.repository');
const CONFIG = require('../../shared/config/config');

const chatbotService = {};

const getAiChatStreamUrls = () => {
    const primary = CONFIG.aiApmlUrl || process.env.AI_APML_SERVICE_URL || 'https://ai.apml.in';
    const fallback = CONFIG.aiApmlFallbackUrl || process.env.AI_APML_SERVICE_FALLBACK_URL || 'https://ai2.apml.in';
    const cleanPrimary = String(primary).replace(/\/+$/, '');
    const cleanFallback = String(fallback).replace(/\/+$/, '');

    const urls = [`${cleanPrimary}/ai-insight-chat/stream`];
    if (cleanFallback && cleanFallback !== cleanPrimary) {
        urls.push(`${cleanFallback}/ai-insight-chat/stream`);
    }
    return urls;
};

// ─── STREAMING CHAT ───────────────────────────────────────────────────────────
// Connects to the Python SSE streaming endpoint and forwards chunks via callbacks.
// Returns a destroy() function the caller can use to abort (e.g. on client disconnect).
chatbotService.aiChatStream = ({ query, chatId, userId, userName, userRole, clientId, companyId, role, token, company }, onChunk, onDone, onError) => {
    let fullAnswer = '';
    let buffer = '';
    let settled = false;
    let currentGotStream = null;

    const resolvedChatId = chatId || randomUUID();
    const rawSecret = CONFIG.aiSecretKey || process.env.AI_SECRET_KEY;
    const apiKey = rawSecret ? createHash('sha256').update(rawSecret).digest('hex') : null;

    // Ensure onDone / onError are each called at most once
    const settle = (fn, arg) => {
        if (settled) return;
        settled = true;
        fn(arg);
    };

    const urls = getAiChatStreamUrls();

    const connectStream = (urlIndex = 0) => {
        const streamUrl = urls[urlIndex];

        const gotStream = got.stream(streamUrl, {
            method: 'POST',
            headers: {
                accept: 'application/json',
                'content-type': 'application/json',
                token: String(token),
                role: String(role),
                'user-id': String(userId),
                sessionId: resolvedChatId,
                'session-id': resolvedChatId,
                ...(apiKey ? { 'x-api-key': apiKey, 'X-API-KEY': apiKey } : {}),
                ...(company ? { company: String(company) } : {}),
            },
            body: JSON.stringify({ query }),
            timeout: 60000,
            throwHttpErrors: false,
        });

        currentGotStream = gotStream;

        gotStream.on('error', (err) => {
            if (!fullAnswer && urlIndex + 1 < urls.length) {
                connectStream(urlIndex + 1);
            } else {
                settle(onError, err);
            }
        });

        gotStream.on('response', (response) => {
            if (response.statusCode < 200 || response.statusCode >= 300) {
                gotStream.destroy();
                if (!fullAnswer && urlIndex + 1 < urls.length) {
                    connectStream(urlIndex + 1);
                } else {
                    settle(onError, new Error(`AI stream service returned status ${response.statusCode}`));
                }
            }
        });

        let finalResultData = null;

        gotStream.on('data', (rawChunk) => {
            if (settled) return;
            buffer += rawChunk.toString('utf8');
            const lines = buffer.split('\n');
            buffer = lines.pop(); // keep last incomplete line

            for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed || trimmed.startsWith(':')) continue; // empty or SSE comment

                const payload = trimmed.startsWith('data:') ? trimmed.slice(5).trim() : trimmed;

                try {
                    const parsed = JSON.parse(payload);

                    // 1. Handle token
                    if (parsed.token !== undefined && parsed.token !== null) {
                        const tokenStr = String(parsed.token);
                        if (parsed.type === 'thinking' || tokenStr.endsWith('...') || /^(Thinking|Finding intent|Selecting relevant|Searching|Processing)/i.test(tokenStr)) {
                            onChunk({ __type: 'thinking', message: tokenStr });
                        } else {
                            fullAnswer += tokenStr;
                            onChunk(tokenStr);
                        }
                    } else if (parsed.type === 'token' && parsed.message) {
                        fullAnswer += String(parsed.message);
                        onChunk(String(parsed.message));
                    } else if (parsed.type === 'thinking' && parsed.message) {
                        onChunk({ __type: 'thinking', message: parsed.message });
                    }

                    // 2. Handle final_result
                    if (parsed.final_result !== undefined && parsed.final_result !== null) {
                        finalResultData = parsed;
                        if (!fullAnswer || fullAnswer.trim() === '') {
                            fullAnswer = String(parsed.final_result);
                        }
                        onChunk({ __type: 'final_result', ...parsed });
                    }
                } catch {
                    // malformed line — ignore
                }
            }
        });

        gotStream.on('end', async () => {
            if (settled) return;
            try {
                const resolvedAnswer = fullAnswer || finalResultData?.final_result || 'No response';
                const session = await chatBotRepository.upsertChatSession({ chatId: resolvedChatId, title: query, userId, userName, userRole, clientId, companyId });
                await chatBotRepository.addChatMessage({ sessionId: session.id, query, answer: resolvedAnswer });
                settle(onDone, { answer: resolvedAnswer, sessionId: session.id, chatId: session.chatId, finalResultData });
            } catch (err) {
                settle(onError, err);
            }
        });
    };

    connectStream(0);

    // Return a cleanup function so the caller can abort on client disconnect
    return () => { if (!settled) { settled = true; if (currentGotStream) currentGotStream.destroy(); } };
};

module.exports = chatbotService;