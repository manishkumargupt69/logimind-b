const got = require('got');
const CONFIG = require("../config/config");
const logger = require('../logging/winstonLogger')('[Sms]');


module.exports = {
    sendSms:async (mobile , otp) => {
        try {
            otp = otp ? otp : Math.floor(100000 + Math.random() * 900000);
            const response = await got.post(CONFIG.smsUrl, {
                json: {
                    apikey: CONFIG.smsKey,           // your API key from mtalkz
                    senderid: "APMLTD",              // your approved sender ID
                    number: mobile,                  // recipient mobile number
                    message: `Dear User,\n${otp} is the OTP to login.\nOTPs are SECRET, DO NOT disclose it to anyone.\nThanks,\nAPML`,
                    format: "json"
                },
                responseType: 'json'
            });

            return response.body;
        } catch (error) {
            logger.error(`Error sending SMS: ${error.message}`);
        }
    }
}
