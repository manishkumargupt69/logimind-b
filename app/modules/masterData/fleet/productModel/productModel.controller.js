const router = require('express').Router();
const { requestHandler } = require('../../../../shared/http/reqHandler');
const authService = require('../../../../auth/auth.service');

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData,
} = require('../../../../shared/helpers/masterCreator')({ table: 'MST_FLT_Product_Model' });

/**
 * @swagger
 * tags:
 *   - name: Product Model
 *     description: Product model master management APIs
 *
 * components:
 *   schemas:
 *     ProductModelBase:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         modelName:
 *           type: string
 *         makeId:
 *           type: string
 *           format: uuid
 *         productName:
 *           type: string
 *         nsd:
 *           type: number
 *         size:
 *           type: string
 *         totalTyres:
 *           type: integer
 *         tareWeightTon:
 *           type: number
 *         capacityTon:
 *           type: number
 *         grossWeightTon:
 *           type: number
 *         emissionStandardId:
 *           type: string
 *           format: uuid
 *         noOfTyresWithoutStephne:
 *           type: integer
 *         noOfStephne:
 *           type: integer
 *         addBlue:
 *           type: boolean
 *
 *     ProductModelCreate:
 *       type: object
 *       required:
 *         - modelName
 *         - makeId
 *         - productName
 *         - nsd
 *         - size
 *         - tareWeightTon
 *         - capacityTon
 *         - grossWeightTon
 *         - emissionStandardId
 *         - totalTyres
 *         - noOfTyresWithoutStephne
 *         - noOfStephne
 *       properties:
 *         modelName:
 *           type: string
 *         makeId:
 *           type: string
 *           format: uuid
 *         tareWeightTon:
 *           type: number
 *         capacityTon:
 *           type: number
 *         grossWeightTon:
 *           type: number
 *         emissionStandardId:
 *           type: string
 *           format: uuid
 *         totalTyres:
 *           type: integer
 *         noOfTyresWithoutStephne:
 *           type: integer
 *         noOfStephne:
 *           type: integer
 *         addBlue:
 *           type: boolean
 *
 *     ProductModelUpdate:
 *       allOf:
 *         - $ref: '#/components/schemas/ProductModelCreate'
 *
 * paths:
 *   /productModel/search-productModel:
 *     post:
 *       summary: Search product model records
 *       tags: [Product Model]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *       responses:
 *         200:
 *           description: Product model records fetched
 *
 *   /productModel/details-productModel/{id}:
 *     post:
 *       summary: Get product model by ID
 *       tags: [Product Model]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - in: path
 *           name: id
 *           required: true
 *           schema:
 *             type: string
 *             format: uuid
 *       responses:
 *         200:
 *           description: Product model details fetched
 *
 *   /productModel/add-productModel:
 *     post:
 *       summary: Add product model
 *       tags: [Product Model]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ProductModelCreate'
 *       responses:
 *         201:
 *           description: Product model created
 *
 *   /productModel/update-productModel/{id}:
 *     put:
 *       summary: Update product model
 *       tags: [Product Model]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - in: path
 *           name: id
 *           required: true
 *           schema:
 *             type: string
 *             format: uuid
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ProductModelUpdate'
 *       responses:
 *         200:
 *           description: Product model updated
 *
 *   /productModel/delete-productModel/{id}:
 *     delete:
 *       summary: Delete product model
 *       tags: [Product Model]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - in: path
 *           name: id
 *           required: false
 *           schema:
 *             type: string
 *             format: uuid
 *       responses:
 *         200:
 *           description: Product model deleted
 */

router.all('*', authService.validate);

router.post('/search-productModel', (req, res, next) => {
    if (req.user.role !== 'Super Admin') {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-productModel/:id', (req, res, next) => {
    if (req.user.role !== 'Super Admin') {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-productModel', (req, res) => {
    req.body.companyId = req.headers['company'];
    return requestHandler(addData)(req, res);
});

router.put('/update-productModel/:id', (req, res) => {
    req.body.companyId = req.headers['company'];
    return requestHandler(updateData)(req, res);
});

router.delete('/delete-productModel/:id?', requestHandler(softDeleteData));

module.exports = router;
