const bcrypt = require('bcrypt');

const BCRYPT_ROUNDS = 10;
const OTP_EXPIRY_MS = 10 * 60 * 1000;
const MPIN_REGEX = /^\d{4,6}$/;

const generateOtp = (length = 6) => {
    const lowerBound = 10 ** (length - 1);
    const upperBound = (10 ** length) - 1;
    return String(Math.floor(lowerBound + Math.random() * (upperBound - lowerBound + 1)));
};

const getOtpExpiry = () => new Date(Date.now() + OTP_EXPIRY_MS);
const validateMpinFormat = (mpin) => MPIN_REGEX.test(mpin);
const hashSecret = async (value) => bcrypt.hash(value, BCRYPT_ROUNDS);

const compareSecret = async (plainValue, hashedValue) => {
    if (!plainValue || !hashedValue) return false;
    if (plainValue === hashedValue) return true;

    try {
        return await bcrypt.compare(plainValue, hashedValue);
    } catch (error) {
        return false;
    }
};

module.exports = {
    compareSecret,
    generateOtp,
    getOtpExpiry,
    hashSecret,
    validateMpinFormat,
};
