const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({table:'MST_CFG_DocType_Status_Link'})

/**
 * @swagger
 * components:
 *   schemas:
 *     DocTypeStatusLinkBase:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *         docTypeId:
 *           type: string
 *         statusType:
 *           type: string
 *         clientId:
 *           type: integer
 *         createdByRole:
 *           type: string
 *         createdById:
 *           type: string
 *         createdBy:
 *           type: string
 *         companyId:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updateBy:
 *           type: string
 *         updateAt:
 *           type: string
 *           format: date-time
 *       example:
 *         id: "uuid"
 *         docTypeId: "DOC-TYPE-1"
 *         statusType: "STATUS-1"
 *         clientId: 1000
 *         createdByRole: "Super Admin"
 *         createdById: "user-uuid"
 *         createdBy: "Admin"
 *         companyId: "company-uuid"
 *         createdAt: "2025-01-01T10:00:00Z"
 *         updateBy: "Admin"
 *         updateAt: "2025-01-02T10:00:00Z"
 *
 *     DocTypeStatusLinkCreate:
 *       type: object
 *       required:
 *         - docTypeId
 *         - statusTypeId
 *       properties:
 *         docTypeId:
 *           type: string
 *         statusTypeId:
 *           type: string
 *       example:
 *         docTypeId: "DOC-TYPE-1"
 *         statusTypeId: "STATUS-1"
 *
 *     DocTypeStatusLinkUpdate:
 *       type: object
 *       properties:
 *         docTypeId:
 *           type: string
 *         statusTypeId:
 *           type: string
 *       example:
 *         docTypeId: "DOC-TYPE-2"
 *         statusTypeId: "STATUS-2"
 */

/**
 * @swagger
 * tags:
 *   name: DocTypeStatusLink
 *   description: Document Type – Status mapping
 */

/**
 * @swagger
 * paths:
 *   /docTypeStatusLink/search-docTypeStatusLink:
 *     post:
 *       summary: Search DocType Status Links
 *       tags: [DocTypeStatusLink]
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
 *               properties:
 *                 page:
 *                   type: integer
 *                 limit:
 *                   type: integer
 *                 sortBy:
 *                   type: string
 *                 sortOrder:
 *                   type: string
 *                   enum: [asc, desc]
 *                 search:
 *                   type: object
 *                   additionalProperties:
 *                     type: string
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                 include:
 *                   type: object
 *                   example:
 *                     docType: true
 *                     statusType: true
 *                     company: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *       responses:
 *         200:
 *           description: List of DocType Status Links
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     type: array
 *                     items:
 *                       $ref: '#/components/schemas/DocTypeStatusLinkBase'
 *
 *   /docTypeStatusLink/details-docTypeStatusLink/{id}:
 *     post:
 *       summary: Get DocType Status Link by ID
 *       tags: [DocTypeStatusLink]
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
 *       responses:
 *         200:
 *           description: DocType Status Link details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/DocTypeStatusLinkBase'
 *
 *   /docTypeStatusLink/add-docTypeStatusLink:
 *     post:
 *       summary: Create DocType Status Link
 *       tags: [DocTypeStatusLink]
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
 *               $ref: '#/components/schemas/DocTypeStatusLinkCreate'
 *       responses:
 *         201:
 *           description: Created successfully
 *
 *   /docTypeStatusLink/update-docTypeStatusLink/{id}:
 *     put:
 *       summary: Update DocType Status Link
 *       tags: [DocTypeStatusLink]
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
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/DocTypeStatusLinkUpdate'
 *       responses:
 *         200:
 *           description: Updated successfully
 *
 *   /docTypeStatusLink/delete-docTypeStatusLink/{id}:
 *     delete:
 *       summary: Soft delete DocType Status Link
 *       tags: [DocTypeStatusLink]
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
 *       requestBody:
 *         required: false
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 id:
 *                   type: string
 *                   description: Single record ID. Optional when id is passed in path.
 *                 ids:
 *                   type: array
 *                   description: Multiple record IDs for bulk soft delete.
 *                   items:
 *                     type: string
 *               example:
 *                 ids:
 *                   - "uuid-1"
 *                   - "uuid-2"
 *       responses:
 *         200:
 *           description: Deleted successfully
 */

router.all('*',authService.validate);

router.post('/search-docTypeStatusLink' ,   (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-docTypeStatusLink/:id' ,  (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = [req.user.clientId , 1000];
        req.body.companyId = [req.headers['company'] ,""];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post('/add-docTypeStatusLink', (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(addData)(req, res, next);
});

router.put('/update-docTypeStatusLink/:id',requestHandler(updateData));

router.delete('/delete-docTypeStatusLink/:id',requestHandler(softDeleteData));


module.exports = router;

