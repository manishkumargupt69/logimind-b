const router = require('express').Router();
const { requestHandler } = require("../../shared/http/reqHandler");
const authService = require("../../auth/auth.service");
const chatbotService = require("./chatBot.service");
const { fetchAllData, fetchById } = require('../../shared/helpers/masterCreator')({
    table: 'MST_AI_Chat_Session',
});

router.all('*', authService.validate);

/**
 * @swagger
 * tags:
 *   name: ChatBot
 *   description: AI-powered chatbot APIs
 */

/**
 * @swagger
 * /chatBot/search-chat-session:
 *   post:
 *     summary: Search AI chat sessions for the logged-in user
 *     tags: [ChatBot]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         RoleHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               page:
 *                 type: integer
 *                 example: 1
 *               limit:
 *                 type: integer
 *                 example: 20
 *               sortBy:
 *                 type: string
 *                 example: updatedAt
 *               sortOrder:
 *                 type: string
 *                 enum: [asc, desc]
 *                 example: desc
 *     responses:
 *       200:
 *         description: List of chat sessions with messages
 *       401:
 *         description: Unauthorized
 */

/**
 * @swagger
 * /chatBot/details-chat-session/{id}:
 *   post:
 *     summary: Get a specific AI chat session with all messages
 *     tags: [ChatBot]
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         RoleHeader: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Chat session UUID
 *     responses:
 *       200:
 *         description: Chat session with messages
 *       404:
 *         description: Not found
 *       401:
 *         description: Unauthorized
 */

/**
 * @swagger
 * /chatBot/ai-chat-stream:
 *   post:
 *     summary: Stream AI chatbot response via Server-Sent Events
 *     tags: [ChatBot]
 *     description: >
 *       Opens an SSE stream. Send `chatId: null` (or omit it) to start a new chat — the server
 *       creates a new session and sets the title from the first query. Send the returned `chatId`
 *       in subsequent requests to continue the same conversation.
 *       Events: `thinking` (AI thinking status), `chunk` (partial token), `done` (full answer +
 *       sessionId + chatId), `error`.
 *     security:
 *       - TokenAuth: []
 *         CompanyHeader: []
 *         RoleHeader: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - query
 *             properties:
 *               query:
 *                 type: string
 *                 example: "What is the status of trip TRIP-001?"
 *               chatId:
 *                 type: string
 *                 nullable: true
 *                 description: >
 *                   Pass null or omit to start a new chat session.
 *                   Pass the chatId returned from a previous done event to continue that chat.
 *                 example: null
 *     responses:
 *       200:
 *         description: SSE stream (text/event-stream)
 *         content:
 *           text/event-stream:
 *             schema:
 *               type: string
 *               example: |
 *                 event: thinking
 *                 data: {"message":"Understanding your request…"}
 *
 *                 event: chunk
 *                 data: {"chunk":"Trip TRIP-001 is "}
 *
 *                 event: chunk
 *                 data: {"chunk":"currently In Trip."}
 *
 *                 event: done
 *                 data: {"answer":"Trip TRIP-001 is currently In Trip.","sessionId":"uuid","chatId":"uuid"}
 *       400:
 *         description: Bad request - query is required
 *       401:
 *         description: Unauthorized
 */

router.post('/ai-chat-stream', async (req, res, next) => {
    try {
        const { query } = req.body;
        if (!query || !String(query).trim()) {
            return res.status(400).json({ message: 'query is required' });
        }

        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no'); // disable nginx buffering
        res.flushHeaders();

        let closed = false;
        const send = (event, data) => {
            if (!closed) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        };

        const destroy = chatbotService.aiChatStream(
            {
                query: String(query).trim(),
                chatId: req.body.chatId || null,
                userId: req.user.id,
                userName: req.user.name,
                userRole: req.user.role,
                clientId: req.user.clientId,
                companyId: req.headers['company'],
                role: req.headers['role'],
                token: req.token,
                company: req.headers['company'],
            },
            (chunk) => {
                if (chunk && typeof chunk === 'object' && chunk.__type === 'thinking') {
                    send('thinking', { message: chunk.message });
                } else if (chunk && typeof chunk === 'object' && chunk.__type === 'final_result') {
                    send('final_result', {
                        final_result: chunk.final_result,
                        intent: chunk.intent,
                        intents: chunk.intents,
                        generated_query: chunk.generated_query,
                        error: chunk.error,
                    });
                } else {
                    send('chunk', { chunk });
                }
            },
            ({ answer, sessionId, chatId, finalResultData }) => {
                send('done', { answer, sessionId, chatId, ...(finalResultData || {}) });
                if (!closed) res.end();
            },
            (err) => {
                send('error', { message: err.message || 'Internal server error' });
                if (!closed) res.end();
            }
        );

        req.on('close', () => { closed = true; destroy(); });
    } catch (err) {
        next(err);
    }
});

router.post('/search-chat-session', (req, res, next) => {
    req.body.sortBy = req.body.sortBy || 'updatedAt';
    req.body.sortOrder = req.body.sortOrder || 'desc';
    req.body.userId = req.user.id;
    req.body.clientId = req.user.clientId;
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-chat-session/:id', (req, res, next) => {
    req.body.userId = req.user.id;
    req.body.clientId = req.user.clientId;
    return requestHandler(fetchById)(req, res, next);
});

module.exports = router;
