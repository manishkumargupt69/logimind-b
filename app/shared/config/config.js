require('dotenv').config();

module.exports ={
    nodeEnv: process.env.NODE_ENV,
    isDev: process.env.NODE_ENV === 'development',
    connectionString: process.env.DATABASE_URL || process.env.postgress_URI,
    jwtSecret: process.env.JWT_SECRET,
    passwordKey: process.env.PASSWORD_KEY,
    bucketName: process.env.BUCKET_NAME ,
    smsUrl: process.env.SMS_SERVICE_URL,
    smsKey: process.env.SMS_SERVICE_KEY,
    whatsAppMtalkApiUrl: process.env.WHATSAPP_MTALK_API_URL ,
    whatsAppMtalkApiKey: process.env.WHATSAPP_MTALK_API_KEY,
    whatsAppInteraktApiUrl: process.env.WHATSAPP_INTERAKT_API_URL,
    whatsAppInteraktApiKey: process.env.WHATSAPP_INTERAKT_API_KEY,
    mtalk:false,
    googleLocationKey: process.env.GOOGLE_LOCATION_KEY,
    googleLocationUrl: process.env.GOOGLE_LOCATION_URL,
    googleDistanceUrl: process.env.GOOGLE_DISTANCE_URL,
    googleTranslateUrl : process.env.GOOGLE_TRANSLATE_URL,
    googleTranslateKey : process.env.GOOGLE_TRANSLATE_KEY,
    aiUrl : process.env.AI_SERVICE_URL,
    aiApmlUrl: process.env.AI_APML_SERVICE_URL,
    aiSecretKey: process.env.AI_SECRET_KEY,
    aiContractClauseWebhookSecret: process.env.AI_CONTRACT_CLAUSE_WEBHOOK_SECRET
}
