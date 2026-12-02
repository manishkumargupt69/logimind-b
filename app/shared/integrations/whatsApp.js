const got = require('got');
const CONFIG = require('../config/config');
const logger = require('../logging/winstonLogger')('[WhatsApp]');

module.exports = {
    sendWhatsAppMtalkOtp : async (mobile , otp) => {
        try {
            const response = await got.post(CONFIG.whatsAppMtalkApiUrl,{
                headers: {
                    'Authentication': CONFIG.whatsAppMtalkApiKey,
                },
                json: {
                    message: {
                        channel: 'WABA',
                        content: {
                            preview_url: false,
                            type: 'MEDIA_TEMPLATE',
                            mediaTemplate: {
                                templateId: 'login_otp_43',
                                bodyParameterValues: {
                                    '0': otp
                                },
                                buttons: {
                                    actions: [
                                        {
                                            type: 'url',
                                            index: '0',
                                            payload: '1234'
                                        }
                                    ]
                                }
                            },
                            shorten_url: true
                        },
                        recipient: {
                            to: '91' + mobile,
                            recipient_type: 'individual',
                            reference: {
                                cust_ref: 'Some Customer Ref',
                                messageTag1: 'Message Tag Val1',
                                conversationId: 'Some Optional Conversation ID'
                            }
                        },
                        sender: {
                            from: '919860015001'
                        },
                        preferences: {
                            webHookDNId: '<webHookDNId>'
                        }
                    },
                    metaData: {
                        version: 'v1.0.9'
                    }
                },
                responseType: 'json'
            })
            return response.body;
        } catch (error) {
            logger.error(`Error sending WhatsApp OTP via Mtalk: ${error.message}`);
        }
    },
    sendWhatsAppMtalkMsg : async (mobile) => {
        try {
            const response = await got.post(CONFIG.whatsAppMtalkApiUrl, {
                headers: {
                    'Authentication': CONFIG.whatsAppMtalkApiKey,
                },
                json: {
                    message: {
                        channel: 'WABA',
                        content: {
                            preview_url: false,
                            shorten_url: false,
                            type: 'MEDIA_TEMPLATE',
                            mediaTemplate: {
                                templateId: 'hhg_movement_quotation',
                                media: {
                                    type: 'document',
                                    url: 'http://stagingapi.apml.in/GeneratedDocumentsOther/T/a.pdf',
                                    fileName: 'CLICK HERE'
                                },
                                bodyParameterValues: {
                                    '0': 'Surat',
                                    '1': 'Mumbai',
                                    '2': 'above',
                                    '3': 'https://www.securepay.agarwalpackers.com/',
                                    '4': '9860015001',
                                    '5': 'servicedesk@agarwalpackers.com'
                                }
                            }
                        },
                        recipient: {
                            to: '91' + mobile,
                            recipient_type: 'individual'
                        },
                        sender: {
                            from: '919860015001'
                        },
                        preferences: {
                            webHookDNId: '1001'
                        }
                    },
                    metaData: {
                        version: 'v1.0.9'
                    }
                },
                responseType: 'json'
            });
            return response.body;
        } catch (error) {
            logger.error(`Error sending WhatsApp message via Mtalk: ${error.message}`);
        }
    },
    sendWhatsAppInteraktOtp : async (mobile , otp) => {
        try {
            const response = await got.post(CONFIG.whatsAppInteraktApiUrl,{
                headers: {
                    'Authorization': CONFIG.whatsAppInteraktApiKey,
                    'Content-Type': 'application/json'
                },
                json: {
                    "countryCode": "+91",
                    "phoneNumber": mobile,
                    "callbackData": "some text here",
                    "type": "Template",
                    "template": {
                        "name": "login_otp_43",
                        "languageCode": "en",
                        "bodyValues": [otp],
                        "buttonValues": {"0": ["123456"]}
                    }
                },
                responseType: 'json'
            })
            return response.body;
        } catch (error) {
            logger.error(`Error sending WhatsApp OTP via Interakt: ${error.message}`);
        }
    },
    sendWhatsAppInteraktMsg : async (mobile) => {
        try {
            const response = await got.post(CONFIG.whatsAppInteraktApiUrl,{
                headers: {
                    'Authorization': CONFIG.whatsAppInteraktApiKey,
                    'Content-Type': 'application/json'
                },
                json: {
                    "countryCode": "+91",
                    "phoneNumber": mobile,
                    "callbackData": "some text here",
                    "type": "Template",
                    "template": {
                        "name": "hhg_quot",
                        "languageCode": "en",
                        "headerValues": ["http://stagingapi.apml.in/GeneratedDocumentsOther/StoragePI/a.pdf"],
                        "fileName": "Proforma Invoice",
                        "bodyValues": [
                            "Surat","Mumbai","above","https://www.securepay.agarwalpackers.com/","9300300300","servicedesk@agarwalpackers.com"]
                    }
                },
                responseType: 'json'
            })
            return response.body;
        } catch (error) {
            logger.error(`Error sending WhatsApp message via Interakt: ${error.message}`);
        }
    }
}

