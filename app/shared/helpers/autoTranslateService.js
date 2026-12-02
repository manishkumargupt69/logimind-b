const got = require('got');
const CONFIG = require('../config/config');
const logger = require('../logging/winstonLogger')('[AutoTranslateService]');

const autoTranslateService = {};

// Helper function to call Google Translate using got
const callTranslateAPI = async (texts, targetLanguage, sourceLanguage) => {
    const response = await got.post(
        `${CONFIG.googleTranslateUrl}?key=${CONFIG.googleTranslateKey}`,
        {
            json: {
                q: texts,
                target: targetLanguage,
                source: sourceLanguage
            },
            responseType: 'json'
        }
    );
    return response.body; // got uses .body instead of .data
};

autoTranslateService.translateToAllLanguages = async (prisma, text, sourceLanguage = 'en') => {
    try {
        if (!text || typeof text !== 'string' || text.trim() === '') {
            return {};
        }

        const activeLanguages = await prisma.MST_CFG_Language.findMany({
            where: {
                isActive: true,
                code: { not: sourceLanguage }
            },
            select: { code: true, name: true }
        });

        if (activeLanguages.length === 0) {
            logger.warn('No active languages found for translation');
            return {};
        }

        logger.debug(`Translating text to ${activeLanguages.length} languages`);

        const translations = {};

        for (const lang of activeLanguages) {
            try {
                const body = await callTranslateAPI([text], lang.code, sourceLanguage);

                if (body?.data?.translations?.[0]?.translatedText) {
                    const translatedText = body.data.translations[0].translatedText;
                    translations[lang.code] = translatedText;
                    logger.debug(`Translation completed for language ${lang.code}`);
                } else {
                    logger.warn(`Unexpected translate API response format for language ${lang.code}`);
                }

            } catch (err) {
                logger.error(`Failed to translate to ${lang.code}: ${err.message}`);
            }
        }

        return translations;

    } catch (error) {
        logger.error(`Auto-translate failed: ${error.message}`);
        return {};
    }
};

autoTranslateService.batchTranslate = async (prisma, texts, sourceLanguage = 'en') => {
    try {
        if (!texts || !Array.isArray(texts) || texts.length === 0) {
            return [];
        }

        const activeLanguages = await prisma.MST_CFG_Language.findMany({
            where: {
                isActive: true,
                code: { not: sourceLanguage }
            },
            select: { code: true }
        });

        if (activeLanguages.length === 0) {
            return texts.map(() => ({}));
        }

        const results = Array(texts.length).fill(null).map(() => ({}));

        for (const lang of activeLanguages) {
            try {
                const body = await callTranslateAPI(texts, lang.code, sourceLanguage);

                if (body?.data?.translations) {
                    body.data.translations.forEach((translation, index) => {
                        if (translation.translatedText) {
                            results[index][lang.code] = translation.translatedText;
                        }
                    });
                    logger.debug(`Batch translated ${texts.length} texts to ${lang.code}`);
                }

            } catch (err) {
                logger.error(`Batch translate error to ${lang.code}: ${err.message}`);
            }
        }

        return results;

    } catch (error) {
        logger.error(`Batch translate failed: ${error.message}`);
        return texts.map(() => ({}));
    }
};

autoTranslateService.translateToLanguage = async (text, targetLanguage, sourceLanguage = 'en') => {
    try {
        const body = await callTranslateAPI([text], targetLanguage, sourceLanguage);
        return body?.data?.translations?.[0]?.translatedText || null;

    } catch (error) {
        logger.error(`Translation error (${sourceLanguage} -> ${targetLanguage}): ${error.message}`);
        return null;
    }
};

module.exports = autoTranslateService;
