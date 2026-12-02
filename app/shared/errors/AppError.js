const HTTP_STATUS = require('../http/httpStatus');

class AppError extends Error {
    constructor(message, statusCode = HTTP_STATUS.INTERNAL_SERVER_ERROR, metadata = {}) {
        super(message);
        this.name = 'AppError';
        this.statusCode = statusCode;
        this.metadata = metadata;
        Error.captureStackTrace?.(this, AppError);
    }

    static badRequest(message, metadata = {}) {
        return new AppError(message, HTTP_STATUS.BAD_REQUEST, metadata);
    }

    static unauthorized(message, metadata = {}) {
        return new AppError(message, HTTP_STATUS.UNAUTHORIZED, metadata);
    }

    static forbidden(message, metadata = {}) {
        return new AppError(message, HTTP_STATUS.FORBIDDEN, metadata);
    }

    static notFound(message, metadata = {}) {
        return new AppError(message, HTTP_STATUS.NOT_FOUND, metadata);
    }

    static unprocessable(message, metadata = {}) {
        return new AppError(message, HTTP_STATUS.UNPROCESSABLE_ENTITY, metadata);
    }

    static internal(message, metadata = {}) {
        return new AppError(message, HTTP_STATUS.INTERNAL_SERVER_ERROR, metadata);
    }
}

module.exports = AppError;
