const router = require("express").Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require('../../../../auth/auth.service');

/**
 * @swagger
 * components:
 *   securitySchemes:
 *     TokenAuth:
 *       type: apiKey
 *       in: header
 *       name: Authorization
 *       description: Enter token directly (no "Bearer" prefix)
 *
 *   schemas:
 *     ProblemTypeMaster:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *         processId:
 *           type: string
 *           nullable: true
 *         subProcessId:
 *           type: string
 *           nullable: true
 *         departmentId:
 *           type: string
 *           nullable: true
 *         name:
 *           type: string
 *         detail:
 *           type: string
 *         summarry:
 *           type: string
 *         companyId:
 *           type: string
 *         clientId:
 *           type: integer
 *         createdByRole:
 *           type: string
 *         createdById:
 *           type: string
 *         createdBy:
 *           type: string
 *           nullable: true
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updateBy:
 *           type: string
 *           nullable: true
 *         updateAt:
 *           type: string
 *           format: date-time
 *           nullable: true
 *
 *     ProblemTypeCreate:
 *       type: object
 *       required:
 *         - name
 *         - detail
 *         - summarry
 *       properties:
 *         processId:
 *           type: string
 *         subProcessId:
 *           type: string
 *         departmentId:
 *           type: string
 *         name:
 *           type: string
 *         detail:
 *           type: string
 *         summarry:
 *           type: string
 *
 *     ProblemTypeUpdate:
 *       type: object
 *       properties:
 *         processId:
 *           type: string
 *         subProcessId:
 *           type: string
 *         departmentId:
 *           type: string
 *         name:
 *           type: string
 *         detail:
 *           type: string
 *         summarry:
 *           type: string
 */

/**
 * @swagger
 * tags:
 *   - name: Problem Type Master
 *     description: Problem Type Master APIs
 */

/**
 * @swagger
 * paths:
 *   /problemType/add-problemType:
 *     post:
 *       summary: Add Problem Type
 *       tags: [Problem Type Master]
 *       security:
 *         - TokenAuth: []
 *       parameters:
 *         - in: header
 *           name: company
 *           required: true
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ProblemTypeCreate'
 *       responses:
 *         201:
 *           description: Created
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                   data:
 *                     $ref: '#/components/schemas/ProblemTypeMaster'
 *
 *   /problemType/search-problemType:
 *     post:
 *       summary: Search Problem Types
 *       tags: [Problem Type Master]
 *       security:
 *         - TokenAuth: []
 *       parameters:
 *         - in: header
 *           name: company
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 page:
 *                   type: integer
 *                 limit:
 *                   type: integer
 *                 search:
 *                   type: object
 *                 filters:
 *                   type: object
 *                 include:
 *                   type: object
 *                 select:
 *                   type: object
 *       responses:
 *         200:
 *           description: List
 *
 *   /problemType/details-problemType/{id}:
 *     post:
 *       summary: Get Problem Type By ID
 *       tags: [Problem Type Master]
 *       security:
 *         - TokenAuth: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           schema:
 *             type: string
 *         - in: header
 *           name: company
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Details
 *
 *   /problemType/update-problemType/{id}:
 *     put:
 *       summary: Update Problem Type
 *       tags: [Problem Type Master]
 *       security:
 *         - TokenAuth: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           schema:
 *             type: string
 *         - in: header
 *           name: company
 *           required: true
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ProblemTypeUpdate'
 *       responses:
 *         200:
 *           description: Updated
 *
 *   /problemType/delete-problemType/{id}:
 *     delete:
 *       summary: Delete Problem Type
 *       tags: [Problem Type Master]
 *       security:
 *         - TokenAuth: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           schema:
 *             type: string
 *         - in: header
 *           name: company
 *           schema:
 *             type: string
 *       responses:
 *         200:
 *           description: Deleted
 */



const { fetchAllData , updateData ,addData, fetchById , deleteData} = require("../../../../shared/helpers/masterCreator")({table: 'MST_ADM_Problem_Type'})

router.all("*" , authService.validate);

router.post("/add-problemType" , (req, res) => {
    req.body.companyId = req.headers['company'];
    return requestHandler(addData)(req, res);
});

router.post('/search-problemType', (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.put('/update-problemType/:id', (req, res) => {
    req.body.companyId = req.headers['company'];
    return requestHandler(updateData)(req, res);
});

router.post('/details-problemType/:id',   (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.delete('/delete-problemType/:id?', requestHandler(deleteData));

module.exports = router;
