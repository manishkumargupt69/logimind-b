const nodemailer = require('nodemailer');
const AppError = require('../errors/AppError');

const normalizeSmtpConfig = (smtpConfig = null) => {
    if (!smtpConfig) return {};
    const user = smtpConfig.user || smtpConfig.email || smtpConfig.smtpUser;
    const pass = smtpConfig.password || smtpConfig.pass || smtpConfig.smtpPass;
    const fromAddress = smtpConfig.from || smtpConfig.fromEmail || user;
    const fromName = smtpConfig.fromName || smtpConfig.name;

    return {
        host: smtpConfig.host || smtpConfig.smtpHost,
        port: smtpConfig.port || smtpConfig.smtpPort,
        secure: smtpConfig.secure === true || smtpConfig.secure === 'true',
        user,
        pass,
        from: fromName ? `"${fromName}" <${fromAddress}>` : fromAddress,
    };
};

const getTransporter = (smtpConfig = null) => {
    const resolvedConfig = normalizeSmtpConfig(smtpConfig);

    if (
        !resolvedConfig.host
        || !resolvedConfig.port
        || !resolvedConfig.user
        || !resolvedConfig.pass
        || !resolvedConfig.from
    ) {
        throw AppError.internal('SMTP configuration is missing');
    }

    return nodemailer.createTransport({
        host: resolvedConfig.host,
        port: Number(resolvedConfig.port),
        secure: resolvedConfig.secure,
        auth: {
            user: resolvedConfig.user,
            pass: resolvedConfig.pass,
        },
    });
};

module.exports.sendEmail = async ({ to, subject, text, html, smtpConfig }) => {
    if (!to) throw AppError.badRequest('email is required');
    if (!subject) throw AppError.badRequest('subject is required');
    if (!text && !html) throw AppError.badRequest('message is required');

    const resolvedConfig = normalizeSmtpConfig(smtpConfig);
    const transporter = getTransporter(resolvedConfig);
    return transporter.sendMail({
        from: resolvedConfig.from,
        to,
        subject,
        text,
        html,
    });
};
