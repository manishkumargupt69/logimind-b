const prisma = require('../../shared/prisma/prisma');

const voiceCallLogRepository = {
    findMany: (args) => prisma.VoiceData_CallLog.findMany(args),
    count: (args) => prisma.VoiceData_CallLog.count(args),
    findUnique: (args) => prisma.VoiceData_CallLog.findUnique(args),
    findFirst: (args) => prisma.VoiceData_CallLog.findFirst(args),
    updateFeedback: ({ id, clientId, feedback }) => {
        const isSuperAdmin = clientId === undefined || clientId === null;
        return prisma.VoiceData_CallLog.updateMany({
            where: {
                id,
                ...(!isSuperAdmin ? { clientId: Number(clientId) } : {}),
            },
            data: { feedback },
        });
    },
};

module.exports = voiceCallLogRepository;
