const router       = require("express").Router();
const { requestHandler } = require("../../../../shared/http/reqHandler");
const authService  = require("../../../../auth/auth.service");
const workItemService = require("./jobSheetWorkItems.service");

/**
 * @swagger
 * tags:
 *   name: WorkItem
 *   description: Job Sheet Work Item and Mechanic Assignment APIs
 */

/**
 * @swagger
 * paths:
 *   /jobSheetWorkItems/SearchList:
 *     post:
 *       summary: Search distinct work items with pending jobsheet count
 *       tags: [WorkItem]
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
 *                 reAssign:
 *                   type: boolean
 *                   default: false
 *                   description: If false, returns work items with unassigned mechanics. If true, returns work items that have at least one assigned mechanic.
 *       responses:
 *         200:
 *           description: Work item list with pending jobsheet count
 *
 *   /jobSheetWorkItems/detailList:
 *     post:
 *       summary: Get detail list of pending jobsheet work items or assigned mechanics based on reAssign flag
 *       description: |
 *         - When reAssign is false (default): Returns unassigned JobSheets / preventive maintenance items for the work item.
 *         - When reAssign is true: Returns assigned mechanics for this work item on active JobSheets for reassignment.
 *       tags: [WorkItem]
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
 *               required:
 *                 - workItemId
 *               properties:
 *                 workItemId:
 *                   type: string
 *                   format: uuid
 *                   example: "7f5c3f5e-2b8a-4f3a-9c2a-123456789001"
 *                 reAssign:
 *                   type: boolean
 *                   default: false
 *                   description: If false, returns unassigned jobsheets. If true, returns assigned mechanics.
 *                 jobSheetId:
 *                   type: string
 *                   format: uuid
 *                   description: Optional filter by jobSheetId (applicable when reAssign is true)
 *                 page:
 *                   type: integer
 *                   example: 1
 *                 limit:
 *                   type: integer
 *                   example: 50
 *                 search:
 *                   type: string
 *                   example: "JS-001"
 *       responses:
 *         200:
 *           description: Fetched successfully
 *
 *   /jobSheetWorkItems/assign-mechanic:
 *     post:
 *       summary: Assign mechanic(s) to multiple work items across different JobSheets
 *       description: |
 *         Assigns one or more mechanics to multiple work items on different JobSheets.
 *         Duplicate active assignments are automatically prevented.
 *         Active statuses: Pending, Started, OnHold, Resumed.
 *       tags: [WorkItem]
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
 *               required:
 *                 - assignments
 *               properties:
 *                 assignments:
 *                   type: array
 *                   description: List of work items on different jobsheets with mechanics to assign
 *                   items:
 *                     type: object
 *                     required:
 *                       - jobSheetId
 *                       - workItemId
 *                       - mechanics
 *                     properties:
 *                       jobSheetId:
 *                         type: string
 *                         format: uuid
 *                         example: "7f5c3f5e-2b8a-4f3a-9c2a-123456789001"
 *                       workItemId:
 *                         type: string
 *                         format: uuid
 *                         example: "3f5c3f5e-2b8a-4f3a-9c2a-123456789001"
 *                       workSubGroupId:
 *                         type: string
 *                         format: uuid
 *                         nullable: true
 *                         description: Optional - auto-resolved from JobSheet PM if omitted
 *                         example: "2f5c3f5e-2b8a-4f3a-9c2a-123456789001"
 *                       mechanics:
 *                         type: array
 *                         items:
 *                           type: object
 *                           required:
 *                             - mechanicId
 *                           properties:
 *                             mechanicId:
 *                               type: string
 *                               format: uuid
 *                               example: "1f5c3f5e-2b8a-4f3a-9c2a-123456789001"
 *             example:
 *               assignments:
 *                 - jobSheetId: "7f5c3f5e-2b8a-4f3a-9c2a-123456789001"
 *                   workItemId: "3f5c3f5e-2b8a-4f3a-9c2a-123456789001"
 *                   mechanics:
 *                     - mechanicId: "1f5c3f5e-2b8a-4f3a-9c2a-123456789001"
 *                     - mechanicId: "1f5c3f5e-2b8a-4f3a-9c2a-123456789002"
 *                 - jobSheetId: "7f5c3f5e-2b8a-4f3a-9c2a-123456789002"
 *                   workItemId: "3f5c3f5e-2b8a-4f3a-9c2a-123456789002"
 *                   mechanics:
 *                     - mechanicId: "1f5c3f5e-2b8a-4f3a-9c2a-123456789003"
 *       responses:
 *         200:
 *           description: Mechanic(s) assigned successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   message:
 *                     type: string
 *                     example: Mechanic(s) assigned successfully
 *                   data:
 *                     type: object
 *                     properties:
 *                       assignedCount:
 *                         type: integer
 *                         example: 3
 *                       jobSheetsCount:
 *                         type: integer
 *                         example: 2
 *                       itemsCount:
 *                         type: integer
 *                         example: 3
 *                       mechanicsPerJob:
 *                         type: integer
 *                         example: 2
 *         400:
 *           description: Invalid request or mechanic already assigned
 *         401:
 *           description: Unauthorized
 *         404:
 *           description: One or more jobsheets not found
 *         500:
 *           description: Internal server error
 *
 *   /jobSheetWorkItems/reassign-mechanic:
 *     post:
 *       summary: Reassign a mechanic
 *       description: |
 *         Reassigns an existing mechanic assignment on a JobSheet work item to a new mechanic.
 *         Takes the assignment ID from FLT_Mechanics_Assigned_To_Jobsheet and new mechanicId.
 *         The old assignment is deleted from the table (removed from array), and the new mechanic is created with Pending status.
 *       tags: [WorkItem]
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
 *               required:
 *                 - assignmentId
 *                 - mechanicId
 *               properties:
 *                 assignmentId:
 *                   type: string
 *                   format: uuid
 *                   description: ID of FLT_Mechanics_Assigned_To_Jobsheet record
 *                   example: "ed6a21ba-593b-4f2d-8e82-85cd262c3cef"
 *                 mechanicId:
 *                   type: string
 *                   format: uuid
 *                   description: New mechanic master ID from MST_FLT_Mechanic_Master
 *                   example: "1f5c3f5e-2b8a-4f3a-9c2a-123456789001"
 *                 remarks:
 *                   type: string
 *                   nullable: true
 *                   description: Optional remarks for reassignment
 *                   example: "Reassigned due to leave"
 *             example:
 *               assignmentId: "ed6a21ba-593b-4f2d-8e82-85cd262c3cef"
 *               mechanicId: "1f5c3f5e-2b8a-4f3a-9c2a-123456789001"
 *               remarks: "Reassigned due to leave"
 *       responses:
 *         200:
 *           description: Mechanic reassigned successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   message:
 *                     type: string
 *                     example: Mechanic reassigned successfully
 *                   data:
 *                     type: object
 *         400:
 *           description: |
 *             Invalid request. Possible reasons:
 *             - assignmentId is missing
 *             - mechanicId is missing
 *             - Work item or JobSheet is already completed or cancelled
 *             - New mechanic is already active on this work item
 *         401:
 *           description: Unauthorized
 *         404:
 *   /jobSheetWorkItems/add-mechanic:
 *     post:
 *       summary: Add mechanic(s) to a JobSheet work item
 *       description: |
 *         Adds one or more new mechanics to a work item on a JobSheet without affecting existing mechanics.
 *         Duplicate active assignments are automatically prevented.
 *         Active statuses: Pending, Started, OnHold, Resumed.
 *       tags: [WorkItem]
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
 *               required:
 *                 - jobSheetId
 *                 - workItemId
 *                 - mechanics
 *               properties:
 *                 jobSheetId:
 *                   type: string
 *                   format: uuid
 *                   example: "7f5c3f5e-2b8a-4f3a-9c2a-123456789001"
 *                 workItemId:
 *                   type: string
 *                   format: uuid
 *                   example: "3f5c3f5e-2b8a-4f3a-9c2a-123456789001"
 *                 workSubGroupId:
 *                   type: string
 *                   format: uuid
 *                   nullable: true
 *                   description: Optional - auto-resolved from JobSheet PM if omitted
 *                   example: "2f5c3f5e-2b8a-4f3a-9c2a-123456789001"
 *                 mechanics:
 *                   type: array
 *                   items:
 *                     type: object
 *                     required:
 *                       - mechanicId
 *                     properties:
 *                       mechanicId:
 *                         type: string
 *                         format: uuid
 *                         example: "1f5c3f5e-2b8a-4f3a-9c2a-123456789001"
 *             example:
 *               jobSheetId: "7f5c3f5e-2b8a-4f3a-9c2a-123456789001"
 *               workItemId: "3f5c3f5e-2b8a-4f3a-9c2a-123456789001"
 *               mechanics:
 *                 - mechanicId: "1f5c3f5e-2b8a-4f3a-9c2a-123456789001"
 *                 - mechanicId: "1f5c3f5e-2b8a-4f3a-9c2a-123456789002"
 *       responses:
 *         200:
 *           description: Mechanic(s) added successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   message:
 *                     type: string
 *                     example: Mechanic(s) added successfully
 *                   data:
 *                     type: object
 *                     properties:
 *                       addedCount:
 *                         type: integer
 *                         example: 2
 *         400:
 *           description: Invalid request or work already completed
 *         401:
 *           description: Unauthorized
 *         404:
 *           description: JobSheet or work item not found
 *         500:
 *           description: Internal server error
 *   /jobSheetWorkItems/mechanic-tasks:
 *     post:
 *       summary: Fetch incomplete tasks assigned to a mechanic (Pending / OnHold)
 *       description: |
 *         Returns active tasks assigned to a mechanic that are not completed yet.
 *         Only tasks in 'Pending' and 'OnHold' status are returned for reassignment.
 *         Tasks from Closed/Cancelled JobSheets or completed work items are excluded.
 *       tags: [WorkItem]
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
 *               required:
 *                 - mechanicId
 *               properties:
 *                 mechanicId:
 *                   type: string
 *                   format: uuid
 *                   description: Mechanic Master ID from MST_FLT_Mechanic_Master
 *                   example: "1f5c3f5e-2b8a-4f3a-9c2a-123456789001"
 *                 search:
 *                   type: string
 *                   description: Search term matching JobSheet number, vehicle number, or item name/code
 *                   example: "DL01AA1234"
 *                 status:
 *                   type: string
 *                   enum: [Pending, OnHold]
 *                   description: Filter by specific reassignable status (defaults to both Pending and OnHold)
 *                   example: "Pending"
 *                 jobSheetId:
 *                   type: string
 *                   format: uuid
 *                   description: Filter by specific JobSheet ID
 *                   example: "7f5c3f5e-2b8a-4f3a-9c2a-123456789001"
 *                 page:
 *                   type: integer
 *                   default: 1
 *                   example: 1
 *                 limit:
 *                   type: integer
 *                   default: 20
 *                   example: 20
 *             example:
 *               mechanicId: "1f5c3f5e-2b8a-4f3a-9c2a-123456789001"
 *               search: ""
 *               page: 1
 *               limit: 20
 *       responses:
 *         200:
 *           description: Tasks fetched successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   message:
 *                     type: string
 *                     example: Mechanic tasks fetched successfully
 *                   data:
 *                     type: object
 *                     properties:
 *                       tasks:
 *                         type: array
 *                         items:
 *                           type: object
 *                       total:
 *                         type: integer
 *                         example: 5
 *                       page:
 *                         type: integer
 *                         example: 1
 *                       limit:
 *                         type: integer
 *                         example: 20
 *         400:
 *           description: Invalid request (e.g. mechanicId missing)
 *         401:
 *           description: Unauthorized
 *         500:
 *           description: Internal server error
 *   /jobSheetWorkItems/bulk-reassign-mechanic:
 *     post:
 *       summary: Bulk reassign multiple tasks of a mechanic to another mechanic
 *       description: |
 *         Atomically reassigns multiple selected tasks (assignments) to a new mechanic.
 *         Only tasks in 'Pending' or 'OnHold' status can be reassigned.
 *         Old assignments and logs are cleared, tasks on hold are reset to Pending,
 *         and new assignments and work logs are created for the target mechanic.
 *       tags: [WorkItem]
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
 *               required:
 *                 - assignmentIds
 *                 - newMechanicId
 *               properties:
 *                 assignmentIds:
 *                   type: array
 *                   description: Array of assignment IDs from FLT_Mechanics_Assigned_To_Jobsheet
 *                   items:
 *                     type: string
 *                     format: uuid
 *                   example: ["ed6a21ba-593b-4f2d-8e82-85cd262c3cef", "7f5c3f5e-2b8a-4f3a-9c2a-123456789001"]
 *                 newMechanicId:
 *                   type: string
 *                   format: uuid
 *                   description: Target mechanic master ID from MST_FLT_Mechanic_Master
 *                   example: "1f5c3f5e-2b8a-4f3a-9c2a-123456789002"
 *                 remarks:
 *                   type: string
 *                   nullable: true
 *                   description: Optional remarks for the bulk reassignment
 *                   example: "Reassigned due to mechanic absence"
 *             example:
 *               assignmentIds:
 *                 - "ed6a21ba-593b-4f2d-8e82-85cd262c3cef"
 *                 - "7f5c3f5e-2b8a-4f3a-9c2a-123456789001"
 *               newMechanicId: "1f5c3f5e-2b8a-4f3a-9c2a-123456789002"
 *               remarks: "Reassigned due to mechanic absence"
 *       responses:
 *         200:
 *           description: Tasks reassigned successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   message:
 *                     type: string
 *                     example: 2 task(s) reassigned successfully to John Doe
 *                   data:
 *                     type: object
 *         400:
 *           description: Invalid request or task is not in Pending/OnHold status
 *         401:
 *           description: Unauthorized
 *         404:
 *           description: Target mechanic or assignment not found
 *         500:
 *           description: Internal server error
 */

router.all("*", authService.validate);

router.post(["/SearchList", "/searchList"], requestHandler(async (req) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId  = req.user.clientId;
        req.body.companyId = req.headers["company"];
    }
    return workItemService.searchList(req.body);
}));

router.post(["/detailList", "/DetailList"], requestHandler(async (req) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId  = req.user.clientId;
        req.body.companyId = req.headers["company"];
    }
    return workItemService.detailList(req.body);
}));

router.post("/assign-mechanic", requestHandler(async (req) => {
    req.body.assignedBy = req.user.name;
    return workItemService.assignMechanic(req.body);
}));

router.post("/add-mechanic", requestHandler(async (req) => {
    req.body.assignedBy = req.user.name;
    return workItemService.addMechanic(req.body);
}));

router.post("/reassign-mechanic", requestHandler(async (req) => {
    req.body.assignedBy = req.user.name;
    return workItemService.reassignMechanic(req.body);
}));

router.post("/mechanic-tasks", requestHandler(async (req) => {
    if (req.user.role !== "Super Admin") {
        req.body.clientId  = req.user.clientId;
        req.body.companyId = req.headers["company"];
    }
    return workItemService.getMechanicTasks(req.body);
}));

router.post("/bulk-reassign-mechanic", requestHandler(async (req) => {
    req.body.assignedBy = req.user.name;
    return workItemService.bulkReassignMechanic(req.body);
}));

module.exports = router;