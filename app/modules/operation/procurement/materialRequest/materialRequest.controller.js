const router = require('express').Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require("../../../../auth/auth.service");
const mrService = require("./materialRequest.service");

const {fetchAllData, deleteData, fetchById} = require("../../../../shared/helpers/masterCreator")({table: 'INV_Material_Request'});
const {
    fetchAllData: fetchAllMrIssues,
    fetchById: fetchMrIssueById,
} = require("../../../../shared/helpers/masterCreator")({table: 'INV_Material_Request_Detail'});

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
 *     MaterialRequestDetail:
 *       type: object
 *       required:
 *         - itemId
 *         - itemGroupId
 *         - itemSubGroupId
 *         - requestedQty
 *         - uom
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           example: "e3fa08d9-3f77-4cf2-a5e2-2fca2b48951b"
 *         materialRequestId:
 *           type: string
 *           format: uuid
 *           example: "d17d3bc6-5cf7-4e95-b7df-9e7d61d8a22d"
 *         itemId:
 *           type: string
 *           format: uuid
 *           example: "03cdfe57-e016-499f-83ea-d82040341077"
 *         itemName:
 *           type: string
 *           example: "Air Filter"
 *         itemDescription:
 *           type: string
 *           example: "Standard heavy duty air filter"
 *         itemGroupId:
 *           type: string
 *           format: uuid
 *           example: "3a7e1826-05b2-471e-9c73-c66807d72211"
 *         itemSubGroupId:
 *           type: string
 *           format: uuid
 *           example: "cf68e167-692f-4a50-8360-75506f07c7dd"
 *         requestedQty:
 *           type: number
 *           format: float
 *           example: 10
 *         uom:
 *           type: string
 *           example: "NOS"
 *         remarks:
 *           type: string
 *           example: "Urgent requirement for vehicle maintenance"
 *         needDate:
 *           type: string
 *           format: date-time
 *           example: "2025-09-15T10:00:00.000Z"
 *
 *     MaterialRequestDetailItem:
 *       type: object
 *       required:
 *         - itemId
 *         - itemGroupId
 *         - itemSubGroupId
 *         - requestedQty
 *         - uom
 *       properties:
 *         itemId:
 *           type: string
 *           format: uuid
 *           example: "03cdfe57-e016-499f-83ea-d82040341077"
 *         itemName:
 *           type: string
 *           example: "Air Filter"
 *         itemDescription:
 *           type: string
 *           example: "Standard heavy duty air filter"
 *         itemGroupId:
 *           type: string
 *           format: uuid
 *           example: "3a7e1826-05b2-471e-9c73-c66807d72211"
 *         itemSubGroupId:
 *           type: string
 *           format: uuid
 *           example: "cf68e167-692f-4a50-8360-75506f07c7dd"
 *         requestedQty:
 *           type: number
 *           format: float
 *           example: 10
 *         uom:
 *           type: string
 *           example: "NOS"
 *         remarks:
 *           type: string
 *           example: "Urgent requirement for vehicle maintenance"
 *         needDate:
 *           type: string
 *           format: date-time
 *           example: "2025-09-15T10:00:00.000Z"
 *
 *     MaterialRequest:
 *       type: object
 *       required:
 *         - statusId
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           example: "d17d3bc6-5cf7-4e95-b7df-9e7d61d8a22d"
 *         mrNumber:
 *           type: string
 *           example: "MR-2025-0001"
 *         mrDate:
 *           type: string
 *           format: date-time
 *           example: "2025-09-01T15:30:00.000Z"
 *         requestType:
 *           type: string
 *           enum: [JOBSHEET, VEHICLE, EMPLOYEE, DRIVER]
 *           example: "JOBSHEET"
 *         jobSheetId:
 *           type: string
 *           format: uuid
 *           example: "123e4567-e89b-12d3-a456-426614174000"
 *         vehicleId:
 *           type: string
 *           format: uuid
 *           example: "21e1683c-2609-4d43-bdb8-e77d278bdbfa"
 *         employeeId:
 *           type: string
 *           format: uuid
 *           example: "34e1683c-2609-4d43-bdb8-e77d278bdbfa"
 *         driverId:
 *           type: string
 *           format: uuid
 *           example: "ac3aa62f-a5f9-41d5-a427-1b1c6d084eca"
 *         departmentId:
 *           type: string
 *           format: uuid
 *           example: "17a09eb2-da9c-4065-a71d-7045377ae8cf"
 *         remarks:
 *           type: string
 *           example: "Monthly spare parts requisition"
 *         statusId:
 *           type: string
 *           format: uuid
 *           example: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         supervisorId:
 *           type: string
 *           format: uuid
 *           example: "b44f9b7a-d106-48c7-a909-a760f4cc83ba"
 *         submit:
 *           type: boolean
 *           example: false
 *         clientId:
 *           type: integer
 *           example: 1
 *         createdByRole:
 *           type: string
 *           example: "Branch Manager"
 *         createdById:
 *           type: string
 *           format: uuid
 *           example: "8f44b4d1-5121-4567-89ab-cdef12345678"
 *         createdBy:
 *           type: string
 *           example: "John Doe"
 *         createdAt:
 *           type: string
 *           format: date-time
 *           example: "2025-09-01T15:30:00.000Z"
 *         updateBy:
 *           type: string
 *           example: "John Doe"
 *         updateAt:
 *           type: string
 *           format: date-time
 *           example: "2025-09-02T10:00:00.000Z"
 *         companyId:
 *           type: string
 *           format: uuid
 *           example: "cd8b5f0c-172f-4346-a761-e2501418b9ff"
 *         branchId:
 *           type: string
 *           format: uuid
 *           example: "f52bce82-1512-434a-afd8-9ddb850b8e84"
 *         materialRequestDetails:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/MaterialRequestDetail'
 *       example:
 *         id: "d17d3bc6-5cf7-4e95-b7df-9e7d61d8a22d"
 *         mrNumber: "MR-2025-0001"
 *         mrDate: "2025-09-01T15:30:00.000Z"
 *         departmentId: "17a09eb2-da9c-4065-a71d-7045377ae8cf"
 *         remarks: "Monthly spare parts requisition"
 *         statusId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         supervisorId: "b44f9b7a-d106-48c7-a909-a760f4cc83ba"
 *         submit: false
 *         clientId: 1
 *         createdByRole: "Branch Manager"
 *         createdById: "8f44b4d1-5121-4567-89ab-cdef12345678"
 *         createdBy: "John Doe"
 *         createdAt: "2025-09-01T15:30:00.000Z"
 *         companyId: "cd8b5f0c-172f-4346-a761-e2501418b9ff"
 *         branchId: "f52bce82-1512-434a-afd8-9ddb850b8e84"
 *         materialRequestDetails:
 *           - id: "e3fa08d9-3f77-4cf2-a5e2-2fca2b48951b"
 *             materialRequestId: "d17d3bc6-5cf7-4e95-b7df-9e7d61d8a22d"
 *             itemId: "03cdfe57-e016-499f-83ea-d82040341077"
 *             itemName: "Air Filter"
 *             itemDescription: "Standard heavy duty air filter"
 *             itemGroupId: "3a7e1826-05b2-471e-9c73-c66807d72211"
 *             itemSubGroupId: "cf68e167-692f-4a50-8360-75506f07c7dd"
 *             requestedQty: 10
 *             uom: "NOS"
 *             remarks: "Urgent requirement for vehicle maintenance"
 *             needDate: "2025-09-15T10:00:00.000Z"
 *
 *     MaterialRequestCreate:
 *       type: object
 *       required:
 *         - materialRequestDetails
 *       properties:
 *         mrDate:
 *           type: string
 *           format: date-time
 *           example: "2025-09-01T15:30:00.000Z"
 *         requestType:
 *           type: string
 *           enum: [JOBSHEET, VEHICLE, EMPLOYEE, DRIVER]
 *           example: "JOBSHEET"
 *         jobSheetId:
 *           type: string
 *           format: uuid
 *           example: "123e4567-e89b-12d3-a456-426614174000"
 *         vehicleId:
 *           type: string
 *           format: uuid
 *           example: "21e1683c-2609-4d43-bdb8-e77d278bdbfa"
 *         employeeId:
 *           type: string
 *           format: uuid
 *           example: "34e1683c-2609-4d43-bdb8-e77d278bdbfa"
 *         driverId:
 *           type: string
 *           format: uuid
 *           example: "ac3aa62f-a5f9-41d5-a427-1b1c6d084eca"
 *         departmentId:
 *           type: string
 *           format: uuid
 *           example: "17a09eb2-da9c-4065-a71d-7045377ae8cf"
 *         supervisorId:
 *           type: string
 *           format: uuid
 *           example: "b44f9b7a-d106-48c7-a909-a760f4cc83ba"
 *         remarks:
 *           type: string
 *           example: "Monthly spare parts requisition"
 *         submit:
 *           type: boolean
 *           example: false
 *         totalAmount:
 *           type: number
 *           example: 5000
 *           description: "Total estimated amount for approval workflow"
 *         materialRequestDetails:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/MaterialRequestDetailItem'
 *       example:
 *         mrDate: "2025-09-01T15:30:00.000Z"
 *         requestType: "JOBSHEET"
 *         jobSheetId: "123e4567-e89b-12d3-a456-426614174000"
 *         vehicleId: "21e1683c-2609-4d43-bdb8-e77d278bdbfa"
 *         departmentId: "17a09eb2-da9c-4065-a71d-7045377ae8cf"
 *         supervisorId: "b44f9b7a-d106-48c7-a909-a760f4cc83ba"
 *         remarks: "Monthly spare parts requisition"
 *         submit: false
 *         totalAmount: 5000
 *         materialRequestDetails:
 *           - itemId: "03cdfe57-e016-499f-83ea-d82040341077"
 *             itemName: "Air Filter"
 *             itemDescription: "Standard heavy duty air filter"
 *             itemGroupId: "3a7e1826-05b2-471e-9c73-c66807d72211"
 *             itemSubGroupId: "cf68e167-692f-4a50-8360-75506f07c7dd"
 *             requestedQty: 10
 *             uom: "NOS"
 *             remarks: "Urgent requirement for vehicle maintenance"
 *             needDate: "2025-09-15T10:00:00.000Z"
 *
 *     MaterialRequestUpdate:
 *       type: object
 *       properties:
 *         mrDate:
 *           type: string
 *           format: date-time
 *           example: "2025-09-01T15:30:00.000Z"
 *         requestType:
 *           type: string
 *           enum: [JOBSHEET, VEHICLE, EMPLOYEE, DRIVER]
 *           example: "JOBSHEET"
 *         jobSheetId:
 *           type: string
 *           format: uuid
 *           example: "123e4567-e89b-12d3-a456-426614174000"
 *         vehicleId:
 *           type: string
 *           format: uuid
 *           example: "21e1683c-2609-4d43-bdb8-e77d278bdbfa"
 *         employeeId:
 *           type: string
 *           format: uuid
 *           example: "34e1683c-2609-4d43-bdb8-e77d278bdbfa"
 *         driverId:
 *           type: string
 *           format: uuid
 *           example: "ac3aa62f-a5f9-41d5-a427-1b1c6d084eca"
 *         departmentId:
 *           type: string
 *           format: uuid
 *           example: "17a09eb2-da9c-4065-a71d-7045377ae8cf"
 *         supervisorId:
 *           type: string
 *           format: uuid
 *           example: "b44f9b7a-d106-48c7-a909-a760f4cc83ba"
 *         remarks:
 *           type: string
 *           example: "Updated spare parts requisition"
 *         submit:
 *           type: boolean
 *           example: true
 *         statusId:
 *           type: string
 *           format: uuid
 *           example: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         totalAmount:
 *           type: number
 *           example: 5000
 *         materialRequestDetails:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/MaterialRequestDetailItem'
 *       example:
 *         mrDate: "2025-09-01T15:30:00.000Z"
 *         departmentId: "17a09eb2-da9c-4065-a71d-7045377ae8cf"
 *         supervisorId: "b44f9b7a-d106-48c7-a909-a760f4cc83ba"
 *         remarks: "Updated spare parts requisition"
 *         submit: true
 *         statusId: "13f0b838-9dbe-4b44-9501-5a2fdf9046ef"
 *         totalAmount: 5000
 *         materialRequestDetails:
 *           - itemId: "03cdfe57-e016-499f-83ea-d82040341077"
 *             itemName: "Air Filter"
 *             itemDescription: "Standard heavy duty air filter"
 *             itemGroupId: "3a7e1826-05b2-471e-9c73-c66807d72211"
 *             itemSubGroupId: "cf68e167-692f-4a50-8360-75506f07c7dd"
 *             requestedQty: 10
 *             uom: "NOS"
 *             remarks: "Urgent requirement for vehicle maintenance"
 *             needDate: "2025-09-15T10:00:00.000Z"
 *
 */

/**
 * @swagger
 * tags:
 *   name: Material Request
 *   description: Material Request management APIs
 */

/**
 * @swagger
 * paths:
 *   /materialRequest/search-mr:
 *     post:
 *       summary: Get all Material Requests
 *       tags: [Material Request]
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
 *                   additionalProperties:
 *                     type: string
 *                   example:
 *                     mrNumber: "MR-2025-0001"
 *                 filters:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     departmentId: "17a09eb2-da9c-4065-a71d-7045377ae8cf"
 *                     createdAt: ["2025-09-01T00:00:00.000Z", "2025-09-30T23:59:59.000Z"]
 *                 include:
 *                   type: object
 *                   additionalProperties: true
 *                   example:
 *                     department: true
 *                     itemGroup: true
 *                     status: true
 *                     supervisor: true
 *                     materialRequestDetails: true
 *                 select:
 *                   type: object
 *                   additionalProperties:
 *                     type: boolean
 *                   example:
 *                     id: true
 *                     mrNumber: true
 *       responses:
 *         200:
 *           description: List of all Material Requests
 *           content:
 *             application/json:
 *               schema:
 *                 type: array
 *                 items:
 *                   $ref: '#/components/schemas/MaterialRequest'
 *
 *   /materialRequest/details-mr/{id}:
 *     post:
 *       summary: Get Material Request by ID
 *       tags: [Material Request]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Material Request ID
 *           schema:
 *             type: string
 *             format: uuid
 *       responses:
 *         200:
 *           description: Material Request details
 *           content:
 *             application/json:
 *               schema:
 *                 $ref: '#/components/schemas/MaterialRequest'
 *
 *   /materialRequest/add-mr:
 *     post:
 *       summary: Add a new Material Request
 *       tags: [Material Request]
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
 *               $ref: '#/components/schemas/MaterialRequestCreate'
 *       responses:
 *         201:
 *           description: Material Request created successfully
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
 *                     example: Material Request added successfully
 *                   data:
 *                     type: object
 *                     properties:
 *                       mr:
 *                         $ref: '#/components/schemas/MaterialRequest'
 *
 *   /materialRequest/update-mr/{id}:
 *     put:
 *       summary: Update an existing Material Request by ID
 *       tags: [Material Request]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Material Request ID to update
 *           schema:
 *             type: string
 *             format: uuid
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/MaterialRequestUpdate'
 *       responses:
 *         200:
 *           description: Material Request updated successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   message:
 *                     type: string
 *                     example: Material Request updated successfully
 *                   data:
 *                     type: object
 *                     properties:
 *                       mr:
 *                         $ref: '#/components/schemas/MaterialRequest'
 *
 *   /materialRequest/delete-mr/{id}:
 *     delete:
 *       summary: Delete a Material Request by ID
 *       tags: [Material Request]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           description: Material Request ID to delete
 *           schema:
 *             type: string
 *             format: uuid
 *       responses:
 *         200:
 *           description: Material Request deleted successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                     example: success
 *                   data:
 *                     $ref: '#/components/schemas/MaterialRequest'
 *
 *   /materialRequest/issue-mr-material:
 *     post:
 *       summary: Issue material for an approved Material Request
 *       tags: [Material Request]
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
 *               required: [mrIssueId, issueQty]
 *               properties:
 *                 mrIssueId:
 *                   type: string
 *                   format: uuid
 *                   example: "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
 *                 issueQty:
 *                   type: number
 *                   example: 5
 *                 remarks:
 *                   type: string
 *                   example: "Issued 5 units from Store A"
 *                 serialNos:
 *                   type: array
 *                   items:
 *                     type: string
 *                   example: ["SN-001", "SN-002"]
 *       responses:
 *         200:
 *           description: Material issued successfully
 *
 *   /materialRequest/search-mr-issues:
 *     post:
 *       summary: Search material issue records
 *       tags: [Material Request]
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
 *                 filters:
 *                   type: object
 *       responses:
 *         200:
 *           description: List of material issue records
 *
 *   /materialRequest/details-mr-issue/{id}:
 *     post:
 *       summary: Get material issue details by ID
 *       tags: [Material Request]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       parameters:
 *         - name: id
 *           in: path
 *           required: true
 *           schema:
 *             type: string
 *             format: uuid
 *       responses:
 *         200:
 *           description: Material issue details loaded successfully
 *
 *   /materialRequest/consume-mr-material:
 *     post:
 *       summary: Update material consumption for a Material Request
 *       tags: [Material Request]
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
 *               required: [mrDetailId, consumedQty]
 *               properties:
 *                 mrDetailId:
 *                   type: string
 *                   format: uuid
 *                   example: "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
 *                   description: ID of the Material Request Detail record
 *                 consumedQty:
 *                   type: number
 *                   minimum: 0
 *                   example: 3
 *                   description: Total quantity actually consumed (can be 0)
 *       responses:
 *         200:
 *           description: Material consumed successfully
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
 *                     example: Material consumed successfully
 *                   data:
 *                     type: object
 *
 *   /materialRequest/consume-material:
 *     post:
 *       summary: Update material consumption for a Material Request (alias)
 *       tags: [Material Request]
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
 *               required: [mrDetailId, consumedQty]
 *               properties:
 *                 mrDetailId:
 *                   type: string
 *                   format: uuid
 *                   example: "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
 *                   description: ID of the Material Request Detail record
 *                 consumedQty:
 *                   type: number
 *                   minimum: 0
 *                   example: 3
 *                   description: Total quantity actually consumed (can be 0)
 *       responses:
 *         200:
 *           description: Material consumed successfully
 *
 *   /materialRequest/return-mr-material:
 *     post:
 *       summary: Return unconsumed material back to store for a Material Request
 *       tags: [Material Request]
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
 *               required: [mrDetailId, returnedQty]
 *               properties:
 *                 mrDetailId:
 *                   type: string
 *                   format: uuid
 *                   example: "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
 *                   description: ID of the Material Request Detail record
 *                 returnedQty:
 *                   type: number
 *                   minimum: 0.0001
 *                   example: 2
 *                   description: Quantity to return (must be > 0 and <= returnable quantity)
 *                 remarks:
 *                   type: string
 *                   example: "Returned excess material"
 *       responses:
 *         200:
 *           description: Material returned successfully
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
 *                     example: Material returned successfully
 *                   data:
 *                     type: object
 *                     properties:
 *                       totalReturned:
 *                         type: number
 *                         example: 2
 *                       totalReturnAmount:
 *                         type: number
 *                         example: 250
 *
 *   /materialRequest/return-material:
 *     post:
 *       summary: Return unconsumed material back to store for a Material Request (alias)
 *       tags: [Material Request]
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
 *               required: [mrDetailId, returnedQty]
 *               properties:
 *                 mrDetailId:
 *                   type: string
 *                   format: uuid
 *                   example: "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
 *                   description: ID of the Material Request Detail record
 *                 returnedQty:
 *                   type: number
 *                   minimum: 0.0001
 *                   example: 2
 *                   description: Quantity to return (must be > 0 and <= returnable quantity)
 *                 remarks:
 *                   type: string
 *                   example: "Returned excess material"
 *       responses:
 *         200:
 *           description: Material returned successfully
 */

router.all("*", authService.validate);

router.post('/search-mr', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
        req.body.branchId = req.headers['branch'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.post('/details-mr/:id', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
        req.body.branchId = req.headers['branch'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.post("/add-mr", requestHandler(async (req) => {
    const {body} = req;
    body.companyId = req.headers['company'];
    body.branchId = req.headers['branch'];
    body.createdBy = req.user.name;
    body.createdByRole = req.user.role;
    body.clientId = req.user.clientId;
    body.createdById = req.user.id;
    return mrService.addMR(body);
}));

router.put('/update-mr/:id', requestHandler(async (req) => {
    const {id} = req.params;
    const {body} = req;
    body.updateAt = new Date();
    body.updateBy = req.user.name;
    return mrService.updateMR(body, id);
}));

router.delete('/delete-mr/:id?', requestHandler(deleteData));

router.post('/issue-mr-material', requestHandler(async (req) => {
    req.body.issuedBy = req.user.name;
    req.body.issuedById = req.user.id;
    req.body.issuedByRole = req.user.role;
    return mrService.issueMaterial(req.body);
}));

router.post('/search-mr-issues', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchAllMrIssues)(req, res, next);
});

router.post('/details-mr-issue/:id', (req, res, next) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchMrIssueById)(req, res, next);
});

const handleConsumeMrMaterial = async (req) => {
    req.body.updateBy = req.user?.name;
    req.body.updateById = req.user?.id;
    return mrService.consumeMaterial(req.body);
};

router.post('/consume-mr-material', requestHandler(handleConsumeMrMaterial));
router.post('/consume-material', requestHandler(handleConsumeMrMaterial));

const handleReturnMrMaterial = async (req) => {
    req.body.returnedBy = req.user.name;
    req.body.returnedById = req.user.id;
    req.body.returnedByRole = req.user.role;
    return mrService.returnMaterial(req.body);
};

router.post('/return-mr-material', requestHandler(handleReturnMrMaterial));
router.post('/return-material', requestHandler(handleReturnMrMaterial));

module.exports = router;