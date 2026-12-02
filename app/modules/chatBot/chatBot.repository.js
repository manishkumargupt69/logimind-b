const prisma = require("../../shared/prisma/prisma");
const { randomUUID } = require('crypto');

// Creates a new session if chatId is new; returns existing session if chatId already exists.
// title is set only on creation (first query of that chat).
async function upsertChatSession({ chatId, title, userId, userName, userRole, clientId, companyId }) {
    const resolvedChatId = chatId || randomUUID();
    const existing = await prisma.MST_AI_Chat_Session.findUnique({
        where: { chatId: resolvedChatId },
        select: { id: true, chatId: true, title: true },
    });

    if (existing) return existing;

    return prisma.MST_AI_Chat_Session.create({
        data: {
            chatId: resolvedChatId,
            title: String(title || '').slice(0, 100) || null,
            userId,
            userName,
            userRole,
            clientId: parseInt(clientId),
            companyId,
        },
    });
}

function addChatMessage({ sessionId, query, answer }) {
    return prisma.MST_AI_Chat_Message.create({
        data: { sessionId, query, answer },
    });
}

module.exports = {
    upsertChatSession,
    addChatMessage
};

