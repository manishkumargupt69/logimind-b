const router = require('express').Router();
const authService = require('../../../../auth/auth.service');
const { requestHandler } = require('../../../../shared/http/reqHandler');

const {
    fetchAllData,
    fetchById,
} = require('../../../../shared/helpers/masterCreator')({ table: 'HUB_INV_CN_Transaction' });

/**
 * @swagger
 * tags:
 *   - name: HubCNInvTransaction
 *     description: Hub inventory movement ledger
 *
 * /hubCNInvTransaction/search-hub-cn-inv-transaction:
 *   post:
 *     summary: Search hub inventory movement transactions
 *     tags: [HubCNInvTransaction]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 *
 * /hubCNInvTransaction/details-hub-cn-inv-transaction/{id}:
 *   post:
 *     summary: Get hub inventory movement transaction details
 *     tags: [HubCNInvTransaction]
 *     security:
 *       - TokenAuth: []
 *       - CompanyHeader: []
 *       - RoleHeader: []
 *       - BranchHeader: []
 */

const include = {
    hubCNInv: true,
    hubCNInvDetail: true,
    scanSession: true,
    hubReceiving: true,
    hubLoading: true,
    fcHeader: true,
    trip: true,
    sourceLocation: true,
    targetLocation: true,
};

router.all('*', authService.validate);

router.post('/search-hub-cn-inv-transaction', (req, res, next) => {
    req.body.clientId = req.user.clientId;
    req.body.include = req.body.include || include;
    req.body.sortBy = req.body.sortBy || 'eventDate';
    req.body.sortOrder = req.body.sortOrder || 'desc';
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-hub-cn-inv-transaction/:id', (req, res, next) => {
    req.body.clientId = req.user.clientId;
    req.body.include = req.body.include || include;
    return requestHandler(fetchById)(req, res, next);
});

module.exports = router;
