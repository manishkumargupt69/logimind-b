const router = require('express').Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const stationaryService = require("./stationary.service");

const {
    fetchAllData: fetchAllStationaryData,
    fetchById: fetchStationaryById,
    updateData: updateStationaryData,
    softDeleteData: softDeleteStationaryData
} = require("../../../../shared/helpers/masterCreator")({ table: 'MST_OPS_Stationary' });

const {
    fetchAllData: fetchAllLeafData,
    fetchById: fetchLeafById
} = require("../../../../shared/helpers/masterCreator")({ table: 'MST_OPS_Stationary_Leaf' });


/**
 * @swagger
 * components:
 *   schemas:
 *     StationaryBook:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         bookName:
 *           type: string
 *         bookTypeId:
 *           type: string
 *           format: uuid
 *         bookForId:
 *           type: string
 *           format: uuid
 *         branchId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         customerId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *         natureId:
 *           type: string
 *           format: uuid
 *         prefix:
 *           type: string
 *         suffix:
 *           type: string
 *         startNumber:
 *           type: integer
 *         endNumber:
 *           type: integer
 *         padding:
 *           type: integer
 *           nullable: true
 *           example: 3
 *         startDate:
 *           type: string
 *           format: date-time
 *         endDate:
 *           type: string
 *           format: date-time
 *         statusId:
 *           type: string
 *           format: uuid
 *         createdBy:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updatedBy:
 *           type: string
 *           nullable: true
 *         updatedAt:
 *           type: string
 *           format: date-time
 *           nullable: true
 *       example:
 *         id: "d3a6a1b1-6c7d-4b9f-b3a1-8a4e3c2f9a0d"
 *         bookName: "Customer Bill Book - Branch 101"
 *         bookTypeId: "40a4c31a-5cf4-4efc-bc41-50184672b34f"
 *         bookForId: "24469629-76b8-4461-a9ca-08fd3ac7abf3"
 *         branchId: "5cbf4b3b-d1e6-43fb-8bf7-dd4882f99cdc"
 *         customerId: null
 *         natureId: "518629fa-c762-472a-aae8-a52d8d2b163f"
 *         prefix: "BR101"
 *         suffix: "CB"
 *         startNumber: 1
 *         endNumber: 100
 *         startDate: "2025-01-01T00:00:00.000Z"
 *         endDate: "2025-12-31T00:00:00.000Z"
 *         statusId: "bb7bd2db-9cad-43ce-bae8-8de262da3945"
 *
 *     StationaryBookCreate:
 *       type: object
 *       required:
 *         - bookName
 *         - bookTypeId
 *         - bookForId
 *         - natureId
 *         - prefix
 *         - startNumber
 *         - endNumber
 *         - startDate
 *         - endDate
 *       properties:
 *         bookName:
 *           type: string
 *         bookTypeId:
 *           type: string
 *         bookForId:
 *           type: string
 *         branchId:
 *           type: string
 *           nullable: true
 *         customerId:
 *           type: string
 *           nullable: true
 *         natureId:
 *           type: string
 *         prefix:
 *           type: string
 *         suffix:
 *           type: string
 *         startNumber:
 *           type: integer
 *         endNumber:
 *           type: integer
 *         padding:
 *           type: integer
 *           nullable: true
 *           description: "Total digit width for leaf numbering padding (e.g. 3 produces 001, 010, 099, 999)"
 *           example: 3
 *         startDate:
 *           type: string
 *           format: date-time
 *         endDate:
 *           type: string
 *           format: date-time
 *         statusId:
 *           type: string
 *           description: "Stationary status ID. Optional, defaults automatically to 'Created' (or 'Submitted' if submit is true)."
 *         submit:
 *           type: boolean
 *           description: "If true, status will be 'Submitted' and leaves will be generated in Unused status (only when nature is SERIES; MANUAL books do not generate leaves). If false or omitted, status is 'Created' and leaves are not generated."
 *       example:
 *         bookName: "Customer Bill Book - Branch 101"
 *         bookTypeId: "40a4c31a-5cf4-4efc-bc41-50184672b34f"
 *         bookForId: "24469629-76b8-4461-a9ca-08fd3ac7abf3"
 *         branchId: "5cbf4b3b-d1e6-43fb-8bf7-dd4882f99cdc"
 *         customerId: null
 *         natureId: "518629fa-c762-472a-aae8-a52d8d2b163f"
 *         prefix: "BR101"
 *         suffix: "CB"
 *         startNumber: 1
 *         endNumber: 100
 *         startDate: "2025-01-01T00:00:00.000Z"
 *         endDate: "2025-12-31T00:00:00.000Z"
 *         statusId: "bb7bd2db-9cad-43ce-bae8-8de262da3945"
 *
 *     StationaryBookUpdate:
 *       type: object
 *       properties:
 *         bookName:
 *           type: string
 *         bookTypeId:
 *           type: string
 *         bookForId:
 *           type: string
 *         branchId:
 *           type: string
 *           nullable: true
 *         customerId:
 *           type: string
 *           nullable: true
 *         natureId:
 *           type: string
 *         prefix:
 *           type: string
 *         suffix:
 *           type: string
 *         startNumber:
 *           type: integer
 *         endNumber:
 *           type: integer
 *         padding:
 *           type: integer
 *           nullable: true
 *           example: 3
 *         startDate:
 *           type: string
 *           format: date-time
 *         endDate:
 *           type: string
 *           format: date-time
 *         statusId:
 *           type: string
 *         submit:
 *           type: boolean
 *           description: "If true, transitions status from 'Created' to 'Submitted' and generates leaves (only when nature is SERIES; MANUAL books do not generate leaves). Once submitted, editing is locked."
 *       example:
 *         bookName: "Customer Bill Book - Branch 101"
 *         bookTypeId: "40a4c31a-5cf4-4efc-bc41-50184672b34f"
 *         bookForId: "24469629-76b8-4461-a9ca-08fd3ac7abf3"
 *         branchId: "5cbf4b3b-d1e6-43fb-8bf7-dd4882f99cdc"
 *         customerId: null
 *         natureId: "518629fa-c762-472a-aae8-a52d8d2b163f"
 *         prefix: "BR101"
 *         suffix: "CB"
 *         startNumber: 1
 *         endNumber: 100
 *         startDate: "2025-01-01T00:00:00.000Z"
 *         endDate: "2025-12-31T00:00:00.000Z"
 *         statusId: "bb7bd2db-9cad-43ce-bae8-8de262da3945"
 *
 *     StationaryBookExtendValidity:
 *       type: object
 *       required:
 *         - endDate
 *       properties:
 *         endDate:
 *           type: string
 *           format: date-time
 *           description: New extended expiry date for the stationary book
 *           example: "2026-12-31T23:59:59.000Z"
 *
 *     StationaryLeaf:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         leafNumber:
 *           type: string
 *         statusId:
 *           type: string
 *           format: uuid
 *         stationaryBookId:
 *           type: string
 *           format: uuid
 *         status:
 *           type: object
 *         stationaryBook:
 *           type: object
 *       example:
 *         id: "f8d8b4b2-8c1d-4e9f-a2b3-9c8d7e6f5a4b"
 *         leafNumber: "BR1011CB"
 *         statusId: "e7b7a3a1-7b0c-4d8e-9a1b-8b7c6d5e4f3a"
 *         stationaryBookId: "d3a6a1b1-6c7d-4b9f-b3a1-8a4e3c2f9a0d"
 *
 *     StationaryLeafBlock:
 *       type: object
 *       properties:
 *         reason:
 *           type: string
 *           nullable: true
 *           description: Reason for blocking the leaf
 *           example: "Damaged leaf"
 */

/**
 * @swagger
 * tags:
 *   - name: Stationary
 *     description: Stationary management APIs
 */

/**
 * @swagger
 * paths:
 *   /stationary/search-stationary:
 *     post:
 *       summary: Get all stationary books
 *       tags: [Stationary]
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
 *                   example: 1
 *                 limit:
 *                   type: integer
 *                   example: 50
 *                 sortBy:
 *                   type: string
 *                   example: createdAt
 *                 sortOrder:
 *                   type: string
 *                   enum: [asc, desc]
 *                   example: desc
 *                 search:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     bookName: "Customer Bill Book"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     bookStatus: "Issued"
 *                     startDate: ["2025-01-01", "2025-12-31"]
 *       responses:
 *         200:
 *           description: List of stationary books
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
 *                       $ref: '#/components/schemas/StationaryBook'
 *
 *   /stationary/details-stationary/{id}:
 *     post:
 *       summary: Get stationary book by ID
 *       tags: [Stationary]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Stationary Book ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: false
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 select:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     id: true
 *                     bookName: true
 *       responses:
 *         200:
 *           description: Stationary book details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/StationaryBook'
 *
 *   /stationary/add-stationary:
 *     post:
 *       summary: Add a new stationary book and auto-create all leaf numbers in Unused status
 *       tags: [Stationary]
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
 *               $ref: '#/components/schemas/StationaryBookCreate'
 *       responses:
 *         201:
 *           description: Stationary book and leaves created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/StationaryBook'
 *
 *   /stationary/update-stationary/{id}:
 *     put:
 *       summary: Update stationary book by ID
 *       tags: [Stationary]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Stationary Book ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StationaryBookUpdate'
 *       responses:
 *         200:
 *           description: Stationary book updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/StationaryBook'
 *
 *   /stationary/extend-validity/{id}:
 *     put:
 *       summary: Extend validity (update end date) of a stationary book
 *       tags: [Stationary]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Stationary Book ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StationaryBookExtendValidity'
 *       responses:
 *         200:
 *           description: Stationary book validity extended successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/StationaryBook'
 *
 *   /stationary/delete-stationary/{id}:
 *     delete:
 *       summary: Soft delete stationary book by ID
 *       tags: [Stationary]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: false
 *           description: Stationary Book ID. Optional for single delete via path; for bulk delete send ids in request body.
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
 *           description: Stationary book deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   message:
 *                     type: string
 *                     example: Stationary book deleted
 *
 *   /stationary/search-unused:
 *     post:
 *       summary: Search stationary leaf numbers (unused/used/blocked) with pagination and filters
 *       tags: [Stationary]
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
 *                   example: 1
 *                 limit:
 *                   type: integer
 *                   example: 50
 *                 sortBy:
 *                   type: string
 *                   example: leafNumber
 *                 sortOrder:
 *                   type: string
 *                   enum: [asc, desc]
 *                   example: asc
 *                 search:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     leafNumber: "101"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     stationaryBookId: "d3a6a1b1-6c7d-4b9f-b3a1-8a4e3c2f9a0d"
 *                     status.codeValue: "Unused"
 *       responses:
 *         200:
 *           description: List of stationary leaves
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
 *                       $ref: '#/components/schemas/StationaryLeaf'
 *
 *   /stationary/details-unused/{id}:
 *     post:
 *       summary: Get stationary leaf details by ID
 *       tags: [Stationary]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Stationary Leaf ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: false
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 select:
 *                   type: object
 *                   additionalProperties: true
 *       responses:
 *         200:
 *           description: Stationary leaf details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/StationaryLeaf'
 *
 *   /stationary/block-unused/{id}:
 *     put:
 *       summary: Block a specific unused stationary leaf number
 *       tags: [Stationary]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Stationary Leaf ID to block
 *           schema:
 *             type: string
 *       requestBody:
 *         required: false
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StationaryLeafBlock'
 *       responses:
 *         200:
 *           description: Stationary leaf blocked successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/StationaryLeaf'
 */

router.all('*', authService.validate);

// Stationary Book CRUD endpoints
router.post('/search-stationary', (req, res, next) => {
    req.body.clientId = req.user.clientId;
    return requestHandler(fetchAllStationaryData)(req, res, next);
});

router.post('/details-stationary/:id', requestHandler(fetchStationaryById));
router.post('/add-stationary', requestHandler(async (req) => stationaryService.addStationary(req.body, req.user)));
router.put('/update-stationary/:id', requestHandler(async (req) => stationaryService.updateStationary(req.params.id, req.body, req.user)));
router.put('/extend-validity/:id', requestHandler(async (req) => stationaryService.extendValidity(req.params.id, req.body?.endDate, req.user)));
router.delete('/delete-stationary/:id?', requestHandler(async (req) => stationaryService.deleteStationary(req.params.id || req.body?.id, req.user)));

// Stationary Unused / Leaf endpoints (via masterCreator & custom service)
router.post('/search-unused', (req, res, next) => {
    if (!req.body.include && !req.body.select) {
        req.body.include = {
            status: true,
            stationaryBook: true
        };
    }
    return requestHandler(fetchAllLeafData)(req, res, next);
});

router.post('/details-unused/:id', (req, res, next) => {
    if (!req.body.include && !req.body.select) {
        req.body.include = {
            status: true,
            stationaryBook: true
        };
    }
    return requestHandler(fetchLeafById)(req, res, next);
});

router.put('/block-unused/:id', requestHandler(async (req) => stationaryService.blockUnusedLeaf(req.params.id, req.body?.reason, req.user)));

module.exports = router;
