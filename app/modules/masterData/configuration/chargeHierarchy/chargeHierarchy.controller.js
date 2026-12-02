const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const chargeHierarchyService = require("./chargeHierarchy.service");

const {
    fetchAllData,
    fetchById,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({table:'MST_CFG_Charge_Hierarchy'})

/**
 * @swagger
 * components:
 *   schemas:
 *     ChargeHierarchyItem:
 *       type: object
 *       required:
 *         - sequence
 *         - geoTypeId
 *       properties:
 *         sequence:
 *           type: integer
 *           minimum: 1
 *           description: Sequence number in the hierarchy (must be unique per client)
 *         geoTypeId:
 *           type: string
 *           description: Geography type ID (must be unique per client)
 *       example:
 *         sequence: 1
 *         geoTypeId: "GEO-TYPE-COUNTRY"
 *
 *     ChargeHierarchyResponse:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *         sequence:
 *           type: integer
 *         geoTypeId:
 *           type: string
 *         clientId:
 *           type: integer
 *         ge:
 *           type: object
 *           properties:
 *             id:
 *               type: string
 *             name:
 *               type: string
 *             code:
 *               type: string
 *             description:
 *               type: string
 *         createdByRole:
 *           type: string
 *         createdById:
 *           type: string
 *         createdBy:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updateBy:
 *           type: string
 *         updateAt:
 *           type: string
 *           format: date-time
 *
 *     ChargeHierarchySaveRequest:
 *       type: object
 *       required:
 *         - hierarchy
 *       properties:
 *         hierarchy:
 *           type: array
 *           minItems: 1
 *           items:
 *             $ref: '#/components/schemas/ChargeHierarchyItem'
 *       example:
 *         hierarchy:
 *           - sequence: 1
 *             geoTypeId: "GEO-TYPE-COUNTRY"
 *           - sequence: 2
 *             geoTypeId: "GEO-TYPE-STATE"
 *           - sequence: 3
 *             geoTypeId: "GEO-TYPE-CITY"
 */

/**
 * @swagger
 * tags:
 *   name: ChargeHierarchy
 *   description: Charge hierarchy configuration management
 */

/**
 * @swagger
 * paths:
 *   /chargeHierarchy/search-chargeHierarchy:
 *     post:
 *       summary: Search Charge Hierarchies (Legacy - for backward compatibility)
 *       tags: [ChargeHierarchy]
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
 *                   example: sequence
 *                 sortOrder:
 *                   type: string
 *                   enum: [asc, desc]
 *                   example: asc
 *       responses:
 *         200:
 *           description: List of Charge Hierarchies
 *
 *   /chargeHierarchy/details-chargeHierarchy/{id}:
 *     post:
 *       summary: Get Charge Hierarchy by ID (Legacy - for backward compatibility)
 *       tags: [ChargeHierarchy]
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
 *           description: Charge hierarchy details
 *
 *   /chargeHierarchy/save-hierarchy:
 *     post:
 *       summary: Save or Update Complete Charge Hierarchy Configuration
 *       description: |
 *         Creates or updates the complete charge hierarchy configuration for a client.
 *         This endpoint replaces the entire hierarchy configuration.
 *
 *         **Rules:**
 *         - Each sequence number must be unique within the client
 *         - Each geoTypeId can only appear once in the hierarchy for a client
 *         - Array must contain at least one item
 *         - Sequences must be positive integers
 *
 *         **Behavior:**
 *         - New items will be created
 *         - Existing items with changed sequences will be updated
 *         - Items not in the request will be deleted
 *       tags: [ChargeHierarchy]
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
 *               $ref: '#/components/schemas/ChargeHierarchySaveRequest'
 *             examples:
 *               simple:
 *                 summary: Simple 3-level hierarchy
 *                 value:
 *                   hierarchy:
 *                     - sequence: 1
 *                       geoTypeId: "GEO-TYPE-COUNTRY"
 *                     - sequence: 2
 *                       geoTypeId: "GEO-TYPE-STATE"
 *                     - sequence: 3
 *                       geoTypeId: "GEO-TYPE-CITY"
 *               extended:
 *                 summary: Extended 5-level hierarchy
 *                 value:
 *                   hierarchy:
 *                     - sequence: 1
 *                       geoTypeId: "GEO-TYPE-REGION"
 *                     - sequence: 2
 *                       geoTypeId: "GEO-TYPE-COUNTRY"
 *                     - sequence: 3
 *                       geoTypeId: "GEO-TYPE-STATE"
 *                     - sequence: 4
 *                       geoTypeId: "GEO-TYPE-DISTRICT"
 *                     - sequence: 5
 *                       geoTypeId: "GEO-TYPE-CITY"
 *       responses:
 *         200:
 *           description: Hierarchy saved successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   message:
 *                     type: string
 *                     example: "Charge hierarchy configured successfully. Created: 2, Updated: 1, Deleted: 0"
 *                   data:
 *                     type: object
 *                     properties:
 *                       data:
 *                         type: array
 *                         items:
 *                           $ref: '#/components/schemas/ChargeHierarchyResponse'
 *                       stats:
 *                         type: object
 *                         properties:
 *                           created:
 *                             type: integer
 *                           updated:
 *                             type: integer
 *                           deleted:
 *                             type: integer
 *                           total:
 *                             type: integer
 *         400:
 *           description: Validation error
 *         401:
 *           description: Unauthorized
 *
 *   /chargeHierarchy/get-hierarchy:
 *     get:
 *       summary: Get Complete Charge Hierarchy Configuration
 *       description: Retrieves the complete charge hierarchy configuration for the authenticated client, ordered by sequence
 *       tags: [ChargeHierarchy]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       responses:
 *         200:
 *           description: Hierarchy retrieved successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   message:
 *                     type: string
 *                     example: "Charge hierarchy fetched successfully"
 *                   data:
 *                     type: object
 *                     properties:
 *                       data:
 *                         type: array
 *                         items:
 *                           $ref: '#/components/schemas/ChargeHierarchyResponse'
 *                       clientId:
 *                         type: integer
 *                       count:
 *                         type: integer
 *         401:
 *           description: Unauthorized
 *
 *   /chargeHierarchy/delete-chargeHierarchy/{id}:
 *     delete:
 *       summary: Soft delete single Charge Hierarchy record (Legacy - use save-hierarchy instead)
 *       tags: [ChargeHierarchy]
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

router.all('*', authService.validate);

// Legacy endpoints for backward compatibility
router.post('/search-chargeHierarchy', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-chargeHierarchy/:id', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
    }
    return requestHandler(fetchById)(req, res, next);
});

router.delete('/delete-chargeHierarchy/:id', requestHandler(softDeleteData));

// New recommended endpoints
router.post('/save-hierarchy', requestHandler(async (req) => {
    const { body, user } = req;

    if (!body.hierarchy) {
        throw AppError.badRequest('Hierarchy data is required in request body');
    }

    return chargeHierarchyService.saveOrUpdateHierarchy(body, user);
}));

router.get('/get-hierarchy', requestHandler(async (req) => {
    const { user } = req;
    return chargeHierarchyService.getHierarchy(user);
}));

module.exports = router;

