const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const swagger = require('../../../../../docs/swagger');

const {
    fetchAllData,
    fetchById,
    addData,
    updateData,
    softDeleteData
} = require("../../../../shared/helpers/masterCreator")({table:'MST_CC_Customer_Ghu_Map'})

/**
 * @swagger
 * components:
 *   schemas:
 *     cusGHUMap:
 *       type: object
 *       required:
 *         - customerGHUCode
 *         - customerGHUDescription
 *         - status
 *         - GHUCode
 *         - customerName
 *         - customerCode
 *         - remark
 *       properties:
 *         id:
 *           type: integer
 *           description: The unique identifier for a cusGHUMap entry
 *         customerGHUCode:
 *           type: string
 *           description: The code of the cusGHUMap entry
 *         customerGHUDescription:
 *           type: string
 *           description: A brief description of the cusGHUMap entry
 *         status:
 *           type: string
 *           description: The status of the cusGHUMap entry (e.g., active, inactive)
 *         GHUCode:
 *           type: string
 *           description: The GHU code associated with the cusGHUMap entry
 *         customerName:
 *           type: string
 *           description: The name of the customer associated with the cusGHUMap entry
 *         customerCode:
 *           type: string
 *           description: The code of the customer associated with the cusGHUMap entry
 *         remark:
 *           type: string
 *           description: Additional remarks or notes about the cusGHUMap entry
 *         createdBy:
 *           type: string
 *           description: The user who created the entry
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: The date and time when the entry was created
 *         updateBy:
 *           type: string
 *           description: The user who last updated the entry
 *         updateAt:
 *           type: string
 *           format: date-time
 *           description: The date and time when the entry was last updated
 *       example:
 *         id: 1
 *         customerGHUCode: "GHU123"
 *         customerGHUDescription: "Description of GHU"
 *         status: "active"
 *         GHUCode: "GHU456"
 *         customerName: "John Doe"
 *         customerCode: "CUST789"
 *         remark: "This is a remark"
 *         createdBy: "Admin"
 *         createdAt: "2025-06-01T10:00:00Z"
 *         updateBy: "Admin"
 *         updateAt: "2025-06-02T08:00:00Z"
 *
 *     createCusGHUMap:
 *       type: object
 *       required:
 *         - customerGHUCode
 *         - customerGHUDescription
 *         - status
 *         - GHUCode
 *         - customerName
 *         - customerCode
 *         - remark
 *       properties:
 *         customerGHUCode:
 *           type: string
 *           description: The code of the cusGHUMap entry
 *         customerGHUDescription:
 *           type: string
 *           description: A brief description of the cusGHUMap entry
 *         status:
 *           type: string
 *           description: The status of the cusGHUMap entry (e.g., active, inactive)
 *         GHUCode:
 *           type: string
 *           description: The GHU code associated with the cusGHUMap entry
 *         customerName:
 *           type: string
 *           description: The name of the customer associated with the cusGHUMap entry
 *         customerCode:
 *           type: string
 *           description: The code of the customer associated with the cusGHUMap entry
 *         remark:
 *           type: string
 *           description: Additional remarks or notes about the cusGHUMap entry
 *       example:
 *         customerGHUCode: "GHU123"
 *         customerGHUDescription: "Description of GHU"
 *         status: "active"
 *         GHUCode: "GHU456"
 *         customerName: "John Doe"
 *         customerCode: "CUST789"
 *         remark: "This is a remark"
 *
 *     updateCusGHUMap:
 *       type: object
 *       required:
 *         - id
 *         - customerGHUCode
 *         - customerGHUDescription
 *         - status
 *         - GHUCode
 *         - customerName
 *         - customerCode
 *         - remark
 *       properties:
 *         id:
 *           type: integer
 *           description: The unique identifier for the cusGHUMap entry
 *         customerGHUCode:
 *           type: string
 *           description: The code of the cusGHUMap entry
 *         customerGHUDescription:
 *           type: string
 *           description: A brief description of the cusGHUMap entry
 *         status:
 *           type: string
 *           description: The status of the cusGHUMap entry (e.g., active, inactive)
 *         GHUCode:
 *           type: string
 *           description: The GHU code associated with the cusGHUMap entry
 *         customerName:
 *           type: string
 *           description: The name of the customer associated with the cusGHUMap entry
 *         customerCode:
 *           type: string
 *           description: The code of the customer associated with the cusGHUMap entry
 *         remark:
 *           type: string
 *           description: Additional remarks or notes about the cusGHUMap entry
 *       example:
 *         id: 1
 *         customerGHUCode: "GHU123"
 *         customerGHUDescription: "Updated description of GHU"
 *         status: "inactive"
 *         GHUCode: "GHU456"
 *         customerName: "Jane Doe"
 *         customerCode: "CUST789"
 *         remark: "Updated remark"
 */

/**
 * @swagger
 * tags:
 *  name: cusGHUMap
 *  description: API for managing cusGHUMap entries
 */

/**
 * @swagger
 * paths:
 *   /cusGHUMap/search-cusGHUMap:
 *     post:
 *       summary: Get all cusGHUMap entries
 *       tags: [cusGHUMap]
 *       security:
 *         - TokenAuth: []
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
 *                   additionalProperties:
 *                     type: string
 *                   example:
 *                     name: "Karnataka"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     isActive: true
 *                     createdAt: ["2024-01-01", "2025-01-01"]
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     country: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     name: true
 *       responses:
 *         200:
 *           description: List of cusGHUMap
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
 *                       $ref: '#/components/schemas/cusGHUMap'
 *         401:
 *           description: Unauthorized
 *
 *   /cusGHUMap/details-cusGHUMap/{id}:
 *     post:
 *       summary: Get cusGHUMap by ID
 *       tags: [cusGHUMap]
 *       security:
 *         - TokenAuth: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: cusGHUMap ID
 *           schema:
 *             type: string
 *       requestBody:
 *         required: false
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     country: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     name: true
 *       responses:
 *         200:
 *           description: cusGHUMap details
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/cusGHUMap'
 *         401:
 *           description: Unauthorized
 *
 * /cusGHUMap/add-cusGHUMap:
 *   post:
 *     summary: Add a new cusGHUMap entry
 *     tags: [cusGHUMap]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/createCusGHUMap'
 *     responses:
 *       201:
 *         description: Entry created successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/cusGHUMap'
 *       400:
 *         description: Invalid input
 *       500:
 *         description: Internal Server Error
 * /cusGHUMap/update-cusGHUMap/{id}:
 *   put:
 *     summary: Update an existing cusGHUMap entry
 *     tags: [cusGHUMap]
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: The ID of the cusGHUMap entry to update
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/updateCusGHUMap'
 *     responses:
 *       200:
 *         description: Entry updated successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/cusGHUMap'
 *       404:
 *         description: Entry not found
 *       500:
 *         description: Internal Server Error
 * /cusGHUMap/delete-cusGHUMap/{id}:
 *   delete:
 *     summary: Delete a cusGHUMap entry
 *     tags: [cusGHUMap]
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: The ID of the cusGHUMap entry to delete
 *     responses:
 *       200:
 *         description: Entry deleted successfully
 *       404:
 *         description: Entry not found
 *       500:
 *         description: Internal Server Error
 */


router.all('*',authService.validate);

router.post('/search-cusGHUMap' , requestHandler(fetchAllData));
router.post('/details-cusGHUMap/:id' , requestHandler(fetchById));
router.post('/add-cusGHUMap', requestHandler(addData));
router.put('/update-cusGHUMap/:id',requestHandler(updateData));
router.delete('/delete-cusGHUMap/:id?',requestHandler(softDeleteData));

module.exports = router;

