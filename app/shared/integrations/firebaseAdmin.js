const admin = require('firebase-admin');
const fs = require('fs');
const path = require('path');
const config = require('../config/config');
const AppError = require('../errors/AppError');
const logger = require('../logging/winstonLogger')('[FirebaseAdmin]');

const normalizeServiceAccount = (serviceAccount = {}) => {
    const projectId = serviceAccount.projectId || serviceAccount.project_id;
    const clientEmail = serviceAccount.clientEmail || serviceAccount.client_email;
    const privateKey = serviceAccount.privateKey || serviceAccount.private_key;

    if (!projectId || !clientEmail || !privateKey) {
        throw AppError.internal('Invalid Firebase credential configuration');
    }

    return {
        projectId,
        clientEmail,
        privateKey: privateKey.replace(/\\n/g, '\n'),
    };
};

const parseFirebaseJsonConfig = () => {
    if (!config.firebaseServiceAccountJson) {
        return null;
    }

    try {
        const parsed = JSON.parse(config.firebaseServiceAccountJson);
        return normalizeServiceAccount(parsed);
    } catch (error) {
        logger.error(`Invalid FIREBASE_SERVICE_ACCOUNT_JSON: ${error.message}`);
        throw AppError.internal('Invalid Firebase credential configuration');
    }
};

const parseFirebaseJsonFile = () => {
    const configuredPath = config.firebaseServiceAccountPath;
    const defaultPath = path.resolve(process.cwd(), 'utils', 'firebase-serviceAccountKey.json');
    const credentialPath = configuredPath
        ? path.resolve(configuredPath)
        : defaultPath;

    if (!fs.existsSync(credentialPath)) {
        return null;
    }

    try {
        const parsed = JSON.parse(fs.readFileSync(credentialPath, 'utf8'));
        return normalizeServiceAccount(parsed);
    } catch (error) {
        logger.error(`Invalid Firebase credential file: ${error.message}`);
        throw AppError.internal('Invalid Firebase credential configuration');
    }
};

const buildFirebaseServiceAccount = () => {
    const jsonConfig = parseFirebaseJsonConfig();
    if (jsonConfig) {
        return jsonConfig;
    }

    const jsonFileConfig = parseFirebaseJsonFile();
    if (jsonFileConfig) {
        return jsonFileConfig;
    }

    if (
        !config.firebaseProjectId
        || !config.firebaseClientEmail
        || !config.firebasePrivateKey
    ) {
        return null;
    }

    return {
        projectId: config.firebaseProjectId,
        clientEmail: config.firebaseClientEmail,
        privateKey: config.firebasePrivateKey.replace(/\\n/g, '\n'),
    };
};

const getFirebaseAdmin = () => {
    if (admin.apps.length > 0) {
        return admin;
    }

    const serviceAccount = buildFirebaseServiceAccount();
    if (!serviceAccount) {
        throw AppError.internal('Firebase credentials are not configured');
    }

    admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
    });

    return admin;
};

const getMessaging = () => getFirebaseAdmin().messaging();

module.exports = {
    getFirebaseAdmin,
    getMessaging,
};
