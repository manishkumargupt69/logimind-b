const registerAdminRoutes = require('./routes/admin.routes');
const registerBusinessRoutes = require('./routes/business.routes');
const registerMasterRoutes = require('./routes/master.routes');
const registerPlatformRoutes = require('./routes/platform.routes');

module.exports = (app) => {
    registerPlatformRoutes(app);
    registerAdminRoutes(app);
    registerMasterRoutes(app);
    registerBusinessRoutes(app);
};
