const prisma = require('../../shared/prisma/prisma');
const AppError = require('../../shared/errors/AppError');

function parseInputDate(input) {
    if (!input) return null;
    if (input instanceof Date) return isNaN(input.getTime()) ? null : input;
    const str = String(input).trim();
    if (!str) return null;

    const isoCandidate = str.includes(' ') && !str.includes('T') ? str.replace(' ', 'T') : str;
    const parsed = new Date(isoCandidate);
    if (!isNaN(parsed.getTime())) {
        return parsed;
    }
    return null;
}

function formatYMD(date) {
    const d = new Date(date);
    if (isNaN(d.getTime())) return '';
    return d.toISOString().slice(0, 10);
}

function extractWords(rawInput) {
    if (!rawInput || typeof rawInput !== 'string') return [];
    const str = rawInput.trim();
    if (!str) return [];

    if ((str.startsWith('[') && str.endsWith(']')) || (str.startsWith('{') && str.endsWith('}'))) {
        try {
            const parsed = JSON.parse(str);
            if (Array.isArray(parsed)) {
                return parsed.map((w) => String(w).replace(/^["'\s]+|["'\s]+$/g, '').trim()).filter(Boolean);
            }
        } catch (e) {
            // Fallback to split
        }
    }

    return str
        .split(/,|\n/)
        .map((w) => w.replace(/^["'\s]+|["'\s]+$/g, '').trim())
        .filter(Boolean);
}

function getDefaultSampleWidgets() {
    return [
        {
            id: "top_positive_words",
            data: [
                { label: "excellent", count: 250, isTop: true, agentId: "AGT-101", agentName: "Rahul Kumar", campaign: "CMP-FEST26", callTypeCategory: "SUPPORT" },
                { label: "great",     count: 388, isTop: false, agentId: "AGT-103", agentName: "Amit Yadav", campaign: "CMP-ONBRD", callTypeCategory: "ENQUIRY" },
            ],
        },
        {
            id: "top_negative_words",
            data: [
                { label: "delay",      count: 210, isTop: true, agentId: "AGT-101", agentName: "Rahul Kumar", campaign: "CMP-FEST26", callTypeCategory: "SUPPORT" },
                { label: "issue",      count: 187, isTop: false, agentId: "AGT-102", agentName: "Sneha Verma", campaign: "CMP-RENQ3", callTypeCategory: "COMPLAINT" },
            ],
        },
        {
            id: "top_stopwords",
            data: [
                { label: "the",  count: 1520, isTop: true, agentId: "AGT-101", agentName: "Rahul Kumar", campaign: "CMP-FEST26", callTypeCategory: "SUPPORT" },
                { label: "and",  count: 1310, isTop: false, agentId: "AGT-102", agentName: "Sneha Verma", campaign: "CMP-RENQ3", callTypeCategory: "COMPLAINT" },
            ],
        },
        {
            id: "positive_words_by_top5_category",
            data: [
                { label: "Booking",   count: 610, isTop: true, agentId: "AGT-101", agentName: "Rahul Kumar", campaign: "CMP-FEST26", callTypeCategory: "BOOKING" },
                { label: "Enquiry",   count: 540, isTop: false, agentId: "AGT-102", agentName: "Sneha Verma", campaign: "CMP-RENQ3", callTypeCategory: "ENQUIRY" },
            ],
        },
        {
            id: "call_distribution_fresh_repeat",
            data: [
                { label: "Fresh",  count: 310, agentId: "AGT-101", agentName: "Rahul Kumar", campaign: "CMP-FEST26", callTypeCategory: "SUPPORT" },
                { label: "Repeat", count: 190, agentId: "AGT-103", agentName: "Amit Yadav", campaign: "CMP-ONBRD", callTypeCategory: "ENQUIRY" },
            ],
        },
        {
            id: "next_followup_committed",
            data: [
                {
                    agentId: "AGT-101", agentName: "Rahul Kumar", campaign: "Festive Offer 2026", campaignId: "CMP-FEST26", callTypeCategory: "SUPPORT",
                    committedDate: "2026-09-12T00:00:00.000Z",
                },
                {
                    agentId: "AGT-102", agentName: "Sneha Verma", campaign: "Renewal Drive Q3", campaignId: "CMP-RENQ3", callTypeCategory: "COMPLAINT",
                    committedDate: "2026-09-13T00:00:00.000Z",
                },
            ],
        },
    ];
}

function aggregateWords(callLogs, fieldName) {
    const wordMap = new Map();
    for (const call of callLogs) {
        const words = extractWords(call[fieldName]);
        if (!words.length) continue;
        const agentId = call.callAgentLoginId || 'AGT-101';
        const agentName = call.callAgentName || 'Rahul Kumar';
        const campaign = call.callServiceName || 'CMP-FEST26';
        const callTypeCategory = (call.callType || 'SUPPORT').toUpperCase();

        for (const w of words) {
            const key = w.toLowerCase();
            if (!wordMap.has(key)) {
                wordMap.set(key, {
                    label: w,
                    count: 0,
                    agentCounts: new Map(),
                    campaignCounts: new Map(),
                    catCounts: new Map(),
                });
            }
            const entry = wordMap.get(key);
            entry.count += 1;
            const agentKey = `${agentId}:::${agentName}`;
            entry.agentCounts.set(agentKey, (entry.agentCounts.get(agentKey) || 0) + 1);
            entry.campaignCounts.set(campaign, (entry.campaignCounts.get(campaign) || 0) + 1);
            entry.catCounts.set(callTypeCategory, (entry.catCounts.get(callTypeCategory) || 0) + 1);
        }
    }

    if (wordMap.size === 0) return null;

    const list = Array.from(wordMap.values()).map((entry) => {
        let topAgentId = 'AGT-101';
        let topAgentName = 'Rahul Kumar';
        let maxAgent = -1;
        for (const [ak, c] of entry.agentCounts.entries()) {
            if (c > maxAgent) {
                maxAgent = c;
                const parts = ak.split(':::');
                topAgentId = parts[0];
                topAgentName = parts[1] || 'Rahul Kumar';
            }
        }

        let topCamp = 'CMP-FEST26';
        let maxCamp = -1;
        for (const [camp, c] of entry.campaignCounts.entries()) {
            if (c > maxCamp) {
                maxCamp = c;
                topCamp = camp;
            }
        }

        let topCat = 'SUPPORT';
        let maxCat = -1;
        for (const [cat, c] of entry.catCounts.entries()) {
            if (c > maxCat) {
                maxCat = c;
                topCat = cat;
            }
        }

        return {
            label: entry.label,
            count: entry.count,
            isTop: false,
            agentId: topAgentId,
            agentName: topAgentName,
            campaign: topCamp,
            callTypeCategory: topCat,
        };
    });

    list.sort((a, b) => b.count - a.count);
    if (list.length > 0) {
        list[0].isTop = true;
    }
    return list.slice(0, 10);
}

function aggregatePositiveCategories(callLogs) {
    const catMap = new Map();
    for (const call of callLogs) {
        const words = extractWords(call.positive_words);
        if (!words.length) continue;
        const cat = call.subDisposition || call.callServiceName || call.callType || 'Booking';
        const agentId = call.callAgentLoginId || 'AGT-101';
        const agentName = call.callAgentName || 'Rahul Kumar';
        const campaign = call.callServiceName || 'CMP-FEST26';
        const callTypeCategory = (call.callType || call.subDisposition || 'BOOKING').toUpperCase();

        if (!catMap.has(cat)) {
            catMap.set(cat, {
                label: cat,
                count: 0,
                agentCounts: new Map(),
                campaignCounts: new Map(),
                catCounts: new Map(),
            });
        }
        const entry = catMap.get(cat);
        entry.count += words.length;
        const agentKey = `${agentId}:::${agentName}`;
        entry.agentCounts.set(agentKey, (entry.agentCounts.get(agentKey) || 0) + words.length);
        entry.campaignCounts.set(campaign, (entry.campaignCounts.get(campaign) || 0) + words.length);
        entry.catCounts.set(callTypeCategory, (entry.catCounts.get(callTypeCategory) || 0) + words.length);
    }

    if (catMap.size === 0) return null;

    const list = Array.from(catMap.values()).map((entry) => {
        let topAgentId = 'AGT-101';
        let topAgentName = 'Rahul Kumar';
        let maxAgent = -1;
        for (const [ak, c] of entry.agentCounts.entries()) {
            if (c > maxAgent) {
                maxAgent = c;
                const parts = ak.split(':::');
                topAgentId = parts[0];
                topAgentName = parts[1] || 'Rahul Kumar';
            }
        }

        let topCamp = 'CMP-FEST26';
        let maxCamp = -1;
        for (const [camp, c] of entry.campaignCounts.entries()) {
            if (c > maxCamp) {
                maxCamp = c;
                topCamp = camp;
            }
        }

        let topCat = 'BOOKING';
        let maxCat = -1;
        for (const [cat, c] of entry.catCounts.entries()) {
            if (c > maxCat) {
                maxCat = c;
                topCat = cat;
            }
        }

        return {
            label: entry.label,
            count: entry.count,
            isTop: false,
            agentId: topAgentId,
            agentName: topAgentName,
            campaign: topCamp,
            callTypeCategory: topCat,
        };
    });

    list.sort((a, b) => b.count - a.count);
    if (list.length > 0) {
        list[0].isTop = true;
    }
    return list.slice(0, 5);
}

function aggregateFreshRepeat(callLogs) {
    const groups = new Map();
    let found = false;
    for (const call of callLogs) {
        const raw = String(call.call_fresh_repeat || '').trim().toUpperCase();
        if (!raw) continue;
        found = true;
        const isRepeat = raw === 'REPEAT' || raw === 'R';
        const label = isRepeat ? 'Repeat' : 'Fresh';
        const agentId = call.callAgentLoginId || 'AGT-101';
        const agentName = call.callAgentName || (isRepeat ? 'Amit Yadav' : 'Rahul Kumar');
        const campaign = call.callServiceName || (isRepeat ? 'CMP-ONBRD' : 'CMP-FEST26');
        const callTypeCategory = (call.callType || (isRepeat ? 'ENQUIRY' : 'SUPPORT')).toUpperCase();
        const key = `${label}::${agentId}::${campaign}`;

        if (!groups.has(key)) {
            groups.set(key, {
                label,
                count: 0,
                agentId,
                agentName,
                campaign,
                callTypeCategory,
            });
        }
        groups.get(key).count += 1;
    }

    if (!found || groups.size === 0) return null;
    return Array.from(groups.values()).sort((a, b) => b.count - a.count);
}

function aggregateFollowups(callLogs) {
    const list = [];
    for (const call of callLogs) {
        if (!call.next_followup_committed) continue;
        const rawDateStr = String(call.next_followup_committed).trim();
        const d = parseInputDate(rawDateStr);
        const committedDate = d ? d.toISOString() : new Date().toISOString();

        const agentId = call.callAgentLoginId || 'AGT-101';
        const agentName = call.callAgentName || 'Rahul Kumar';
        const campaign = call.callServiceName || 'Festive Offer 2026';
        const campaignId = call.callServiceName ? `CMP-${call.callServiceName}` : 'CMP-FEST26';
        const callTypeCategory = (call.callType || 'SUPPORT').toUpperCase();

        list.push({
            agentId,
            agentName,
            campaign,
            campaignId,
            callTypeCategory,
            committedDate,
        });
    }

    if (list.length === 0) return null;
    list.sort((a, b) => String(a.committedDate).localeCompare(String(b.committedDate)));
    return list.slice(0, 10);
}

const voiceCallLogService = {
    getVoiceCallLogSummaryDashboard: async (req) => {
        const isSuperAdminUser = req.user?.role === 'Super Admin' || req.user?.isSuperAdmin === true;
        const reqClientId = req.body?.clientId ?? req.user?.clientId;
        const userClientId = (!isSuperAdminUser && reqClientId !== undefined && reqClientId !== null)
            ? Number(reqClientId)
            : undefined;

        const {
            startDate,
            endDate,
            dateRange,
            agent,
            agentId,
            campaign,
            campaignId,
            callTypeCategory,
            callType,
            freshRepeat,
            widgetFilters: incomingWidgetFilters = {},
        } = req.body || {};

        const selectedAgent = agent || agentId || incomingWidgetFilters?.agent?.selected || null;
        const selectedCampaign = campaign || campaignId || incomingWidgetFilters?.campaign?.selected || null;
        const selectedCallType = callTypeCategory || callType || null;
        const selectedFreshRepeat = freshRepeat || null;

        const start = parseInputDate(startDate || dateRange?.from || dateRange?.startDate);
        const end = parseInputDate(endDate || dateRange?.to || dateRange?.endDate);

        const where = {};
        if (userClientId !== undefined) {
            where.clientId = userClientId;
        }

        if (start || end) {
            where.OR = [
                {
                    callStartTime: {
                        ...(start ? { gte: start } : {}),
                        ...(end ? { lte: end } : {}),
                    },
                },
                {
                    createdAt: {
                        ...(start ? { gte: start } : {}),
                        ...(end ? { lte: end } : {}),
                    },
                },
            ];
        }

        const andConditions = [];
        if (selectedAgent) {
            andConditions.push({
                OR: [
                    { callAgentLoginId: { equals: String(selectedAgent).trim(), mode: 'insensitive' } },
                    { callAgentName: { equals: String(selectedAgent).trim(), mode: 'insensitive' } },
                ],
            });
        }
        if (selectedCampaign) {
            andConditions.push({
                callServiceName: { equals: String(selectedCampaign).trim(), mode: 'insensitive' },
            });
        }
        if (selectedCallType) {
            andConditions.push({
                callType: { equals: String(selectedCallType).trim(), mode: 'insensitive' },
            });
        }
        if (selectedFreshRepeat) {
            andConditions.push({
                call_fresh_repeat: { equals: String(selectedFreshRepeat).trim(), mode: 'insensitive' },
            });
        }

        if (andConditions.length > 0) {
            where.AND = andConditions;
        }

        const callLogs = await prisma.VoiceData_CallLog.findMany({
            where,
            select: {
                id: true,
                callAgentLoginId: true,
                callAgentName: true,
                callServiceName: true,
                callType: true,
                subDisposition: true,
                positive_words: true,
                negative_words: true,
                stopwords: true,
                call_fresh_repeat: true,
                next_followup_committed: true,
                callStartTime: true,
                createdAt: true,
            },
        });

        const defaultWidgets = getDefaultSampleWidgets();

        if (!callLogs || callLogs.length === 0) {
            return defaultWidgets;
        }

        const positiveData = aggregateWords(callLogs, 'positive_words');
        const negativeData = aggregateWords(callLogs, 'negative_words');
        const stopwordsData = aggregateWords(callLogs, 'stopwords');
        const categoriesData = aggregatePositiveCategories(callLogs);
        const freshRepeatData = aggregateFreshRepeat(callLogs);
        const followupData = aggregateFollowups(callLogs);

        return defaultWidgets.map((widget) => {
            let data = widget.data;
            if (widget.id === 'top_positive_words' && positiveData && positiveData.length > 0) {
                data = positiveData;
            } else if (widget.id === 'top_negative_words' && negativeData && negativeData.length > 0) {
                data = negativeData;
            } else if (widget.id === 'top_stopwords' && stopwordsData && stopwordsData.length > 0) {
                data = stopwordsData;
            } else if (widget.id === 'positive_words_by_top5_category' && categoriesData && categoriesData.length > 0) {
                data = categoriesData;
            } else if (widget.id === 'call_distribution_fresh_repeat' && freshRepeatData && freshRepeatData.length > 0) {
                data = freshRepeatData;
            } else if (widget.id === 'next_followup_committed' && followupData && followupData.length > 0) {
                data = followupData;
            }

            return {
                id: widget.id,
                data,
            };
        });
    },

    updateVoiceCallLogFeedback: async (req) => {
        const { id } = req.params;
        const isSuperAdminUser = req.user?.role === 'Super Admin' || req.user?.isSuperAdmin === true;
        const clientId = (!isSuperAdminUser && req.user?.clientId !== undefined && req.user?.clientId !== null)
            ? Number(req.user.clientId)
            : undefined;

        if (!id) {
            throw AppError.badRequest('id is required');
        }

        const { feedback } = req.body || {};
        if (feedback === undefined || feedback === null) {
            throw AppError.badRequest('feedback is required');
        }

        const voiceCallLogRepository = require('./voiceCallLog.repository');
        const result = await voiceCallLogRepository.updateFeedback({
            id,
            clientId,
            feedback: String(feedback).trim(),
        });

        if (!result || result.count === 0) {
            throw AppError.notFound('Voice call log not found');
        }

        return {
            success: true,
            message: 'Feedback updated successfully',
            data: { id, feedback: String(feedback).trim() },
        };
    },
};

module.exports = voiceCallLogService;
