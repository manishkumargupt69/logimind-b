const morgan = require('morgan');
const createLogger = require('../logging/winstonLogger');

const logger = createLogger('Morgan');

const stream = {
    write: (message) => logger.info(message.trim()),
};

const morganMiddleware = morgan(
    ":remote-addr :method :url :status :res[content-length] - :response-time ms",
    { stream }
);

module.exports = morganMiddleware;