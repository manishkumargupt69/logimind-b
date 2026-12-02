const componentService = {};
const commonErrorHandler = require("../../../../shared/errors/commonErrorHandler");
const AppError = require('../../../../shared/errors/AppError');
const autoTranslateService = require("../../../../shared/helpers/autoTranslateService");  // ✅ NEW
const logger = require("../../../../shared/logging/winstonLogger")('[ComponentService]');

componentService.addComponent = async (prisma, data, userInfo) => {
    try{
        const {
            moduleName,
            componentName,
            componentType,
            description,
            routeLink,
            icon,
            mobileRouteLink,
            mobileIcon,
            bulkUpload,
            isActive = true,
            parentId = null,
            orderNo,
            mobile,
            web,
            autoTranslate = true,
            translations
        } = data;

        if (!moduleName || !componentName || !componentType) {
            throw AppError.badRequest("Required fields are missing");
        }

        return await prisma.$transaction(async (tx) => {
            let finalOrderNo = orderNo;
            if (finalOrderNo == null) {
                const maxOrder = await tx.MST_GBL_Menu.aggregate({
                    where: { parentId },
                    _max: { orderNo: true }
                });
                finalOrderNo = (maxOrder._max.orderNo ?? 0) + 1;
            } else {
                await tx.MST_GBL_Menu.updateMany({
                    where: {
                        parentId,
                        orderNo: {
                            gte: finalOrderNo
                        }
                    },
                    data: {
                        orderNo: {
                            increment: 1
                        }
                    }
                });
            }

            const maxMenu = await tx.MST_GBL_Menu.aggregate({
                _max: { menuId: true }
            });
            const nextMenuId = (maxMenu._max.menuId ?? 0) + 1;

            const createdMenu = await tx.MST_GBL_Menu.create({
                data: {
                    moduleName,
                    componentName,
                    componentType,
                    description,
                    routeLink,
                    mobileRouteLink,
                    mobileIcon,
                    bulkUpload,
                    icon,
                    isActive,
                    parentId,
                    mobile,
                    web,
                    orderNo: finalOrderNo,
                    menuId: nextMenuId,
                    clientId: userInfo.clientId,
                    createdByRole: userInfo.role,
                    createdById: userInfo.id,
                    createdBy: userInfo.name
                }
            });

            let finalTranslations = {};

            if (translations && typeof translations === 'object' && Object.keys(translations).length > 0) {
                // Manual translations provided → use them
                finalTranslations = translations;
                logger.debug('Using manual translations for component create');
            } else if (autoTranslate === true) {
                // Auto-translate using Google Translate API
                logger.debug('Auto-translating component name for create');
                finalTranslations = await autoTranslateService.translateToAllLanguages(
                    tx,
                    componentName,
                    'en'  // Source language
                );
            }

            // Create translation records if we have any
            if (Object.keys(finalTranslations).length > 0) {
                const translationRecords = Object.entries(finalTranslations)
                    .filter(([langCode, value]) => {
                        return langCode && value && typeof value === 'string' && value.trim() !== '';
                    })
                    .map(([langCode, translatedName]) => ({
                        key: `MENU.${componentName}`,
                        entityType: 'MENU',
                        entityId: createdMenu.id,
                        languageCode: langCode,
                        value: translatedName.trim(),
                        clientId: userInfo.clientId,
                        createdBy: userInfo.name,
                        createdById: userInfo.id,
                        createdByRole: userInfo.role,
                    }));

                if (translationRecords.length > 0) {
                    await tx.MST_GBL_Translation.createMany({
                        data: translationRecords,
                        skipDuplicates: true
                    });
                    logger.debug(`Created ${translationRecords.length} component translations`);
                }
            }

            return createdMenu;
        });

    }catch(err){
        throw commonErrorHandler(err , 'Component' ,'addComponent');
    }

};

componentService.updateComponent = async (prisma, id, data, userInfo) => {
    try{
        const {
            moduleName,
            componentName,
            componentType,
            description,
            routeLink,
            mobileRouteLink,
            mobileIcon,
            icon,
            isActive,
            mobile,
            bulkUpload,
            web,
            parentId = null,
            orderNo,
            autoTranslate = true,  // ✅ Default false for updates (don't auto-retranslate)
            translations
        } = data;

        if (!id || !moduleName || !componentName || !componentType) {
            throw AppError.badRequest("Required fields are missing");
        }

        return await prisma.$transaction(async (tx) => {
            const existing = await tx.MST_GBL_Menu.findUnique({
                where: { id },
            });

            if (!existing) {
                throw AppError.notFound("Component not found");
            }

            let finalOrderNo = orderNo;

            if (finalOrderNo != null && finalOrderNo !== existing.orderNo) {
                if (finalOrderNo > existing.orderNo) {
                    await tx.MST_GBL_Menu.updateMany({
                        where: {
                            parentId,
                            orderNo: {
                                gt: existing.orderNo,
                                lte: finalOrderNo
                            }
                        },
                        data: {
                            orderNo: {
                                decrement: 1
                            }
                        }
                    });
                } else {
                    await tx.MST_GBL_Menu.updateMany({
                        where: {
                            parentId,
                            orderNo: {
                                gte: finalOrderNo,
                                lt: existing.orderNo
                            }
                        },
                        data: {
                            orderNo: {
                                increment: 1
                            }
                        }
                    });
                }
            }

            const updated = await tx.MST_GBL_Menu.update({
                where: { id },
                data: {
                    moduleName,
                    componentName,
                    componentType,
                    description,
                    routeLink,
                    mobileRouteLink,
                    mobileIcon,
                    icon,
                    isActive,
                    parentId,
                    mobile,
                    bulkUpload,
                    web,
                    orderNo: finalOrderNo ?? existing.orderNo,
                    updateBy: userInfo.name,
                    updateAt: new Date(),
                }
            });

            // ✅ Handle translations on update
            let finalTranslations = {};

            if (translations && typeof translations === 'object' && Object.keys(translations).length > 0) {
                // Manual translations provided
                finalTranslations = translations;
                logger.debug('Using manual translations for component update');
            } else if (autoTranslate === true) {
                // componentName changed + autoTranslate enabled → retranslate
                logger.debug('Auto-retranslating component name on update');
                finalTranslations = await autoTranslateService.translateToAllLanguages(
                    tx,
                    componentName,
                    'en'
                );
            }

            // Update/create translations if we have any
            if (Object.keys(finalTranslations).length > 0) {
                for (const [langCode, translatedName] of Object.entries(finalTranslations)) {
                    if (!langCode || !translatedName || typeof translatedName !== 'string' || translatedName.trim() === '') {
                        continue;
                    }

                    const trimmedValue = translatedName.trim();

                    const existingTrans = await tx.MST_GBL_Translation.findFirst({
                        where: {
                            entityType: 'MENU',
                            entityId: id,
                            languageCode: langCode
                        }
                    });

                    if (existingTrans) {
                        await tx.MST_GBL_Translation.update({
                            where: { id: existingTrans.id },
                            data: {
                                key : `MENU.${componentName}`,
                                value: trimmedValue,
                                updateBy: userInfo.name,
                                updateAt: new Date()
                            }
                        });
                    } else {
                        await tx.MST_GBL_Translation.create({
                            data: {
                                key: `MENU.${componentName}`,
                                entityType: 'MENU',
                                entityId: id,
                                languageCode: langCode,
                                value: trimmedValue,
                                clientId: userInfo.clientId,
                                createdBy: userInfo.name,
                                createdById: userInfo.id,
                                createdByRole: userInfo.role,
                            }
                        });
                    }
                }
                logger.debug(`Updated translations for ${Object.keys(finalTranslations).length} languages`);
            }

            return updated;
        });

    }catch(err){
        throw commonErrorHandler(err , 'Component' ,'updateComponent');
    }
};

module.exports = componentService;

