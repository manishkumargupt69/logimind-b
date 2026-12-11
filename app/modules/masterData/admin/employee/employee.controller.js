const router = require("express").Router();
const {requestHandler} = require("../../../../shared/http/reqHandler");
const authService = require('../../../../auth/auth.service');
const AppError = require("../../../../shared/errors/AppError");
const employeeService = require("./employee.service");

/**
 * @swagger
 * components:
 *   securitySchemes:
 *     TokenAuth:
 *       type: apiKey
 *       in: header
 *       name: Authorization
 *       description: Enter token directly (no "Bearer" prefix)
 *   schemas:
 *     EmployeeMaster:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *         firstName:
 *           type: string
 *         lastName:
 *           type: string
 *         middleName:
 *           type: string
 *           nullable: true
 *         fullName:
 *           type: string
 *         autoCodeGenerated:
 *           type: boolean
 *         employeeCode:
 *           type: string
 *         email:
 *           type: string
 *         phoneNumber:
 *           type: string
 *         departmentId:
 *           type: string
 *         designationId:
 *           type: string
 *         baseLocationId:
 *           type: string
 *           nullable: true
 *           description: Branch ID used as employee base location
 *         dob:
 *           type: string
 *           format: date-time
 *         doj:
 *           type: string
 *           format: date-time
 *         isActive:
 *           type: boolean
 *         roleId:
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

 *     EmployeeMasterCreate:
 *       type: object
 *       required:
 *         - firstName
 *         - lastName
 *         - fullName
 *         - employeeCode
 *         - email
 *         - phoneNumber
 *         - departmentId
 *         - designationId
 *         - dob
 *         - doj
 *         - roleId
 *       properties:
 *         firstName:
 *           type: string
 *         lastName:
 *           type: string
 *         middleName:
 *           type: string
 *         fullName:
 *           type: string
 *         autoCodeGenerated:
 *           type: boolean
 *         employeeCode:
 *           type: string
 *         email:
 *           type: string
 *         phoneNumber:
 *           type: string
 *         departmentId:
 *           type: string
 *         designationId:
 *           type: string
 *         baseLocationId:
 *           type: string
 *           nullable: true
 *           description: Branch ID used as employee base location
 *         dob:
 *           type: string
 *           format: date-time
 *         doj:
 *           type: string
 *           format: date-time
 *         roleId:
 *           type: string

 *     EmployeeMasterUpdate:
 *       type: object
 *       properties:
 *         firstName:
 *           type: string
 *         lastName:
 *           type: string
 *         middleName:
 *           type: string
 *         fullName:
 *           type: string
 *         autoCodeGenerated:
 *           type: boolean
 *         employeeCode:
 *           type: string
 *         email:
 *           type: string
 *         phoneNumber:
 *           type: string
 *         departmentId:
 *           type: string
 *         designationId:
 *           type: string
 *         baseLocationId:
 *           type: string
 *           nullable: true
 *           description: Branch ID used as employee base location
 *         dob:
 *           type: string
 *           format: date-time
 *         doj:
 *           type: string
 *           format: date-time
 *         roleId:
 *           type: string
 *         isActive:
 *           type: boolean
 * 
 *     EmployeeActiveInactiveRequest:
 *       type: object
 *       required:
 *         - isActive
 *       properties:
 *         isActive:
 *           type: boolean
 *           description: New active status for the employee
 *         reason:
 *           type: string
 *           description: Reason for status change
 *         remark:
 *           type: string
 *           description: Optional remark
 *       example:
 *         isActive: false
 *         reason: "Resigned"
 *         remark: "Employee relieved on notice"
 * 
 *     EmployeeActiveInactiveHistorySearch:
 *       type: object
 *       properties:
 *         page:
 *           type: integer
 *           example: 1
 *         limit:
 *           type: integer
 *           example: 50

 */

/**
 * @swagger
 * tags:
 *   - name: Employee Master
 *     description: Employee Master API operations
 */

/**
 * @swagger
 * paths:
 *   /employee/add-employee:
 *     post:
 *       summary: Add a new employee
 *       tags: [Employee Master]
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
 *               $ref: '#/components/schemas/EmployeeMasterCreate'
 *       responses:
 *         201:
 *           description: Employee created successfully
 *           content:
 *             application/json:
 *               schema:
 *                 type: object
 *                 properties:
 *                   status:
 *                     type: string
 *                   data:
 *                     $ref: '#/components/schemas/EmployeeMaster'

 *   /employee/search-employee:
 *     post:
 *       summary: Search Employee
 *       tags: [Employee Master]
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
 *                   example: 20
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
 *           description: Employee list
 *         401:
 *           description: Unauthorized

 *   /employee/details-employee/{id}:
 *     post:
 *       summary: Get employee by ID
 *       tags: [Employee Master]
 *       security:
 *         - TokenAuth: []
 *         - CompanyHeader: []
 *         - RoleHeader: []
 *         - BranchHeader: []
 *       responses:
 *         200:
 *           description: Employee details
 *         401:
 *           description: Unauthorized

 *   /employee/update-employee/{id}:
 *     put:
 *       summary: Update employee
 *       tags: [Employee Master]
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
 *               $ref: '#/components/schemas/EmployeeMasterUpdate'
 *       responses:
 *         200:
 *           description: Employee updated successfully
 *         401:
 *           description: Unauthorized

 *   /employee/delete-employee/{id}:
 *     delete:
 *       summary: Delete employee
 *       tags: [Employee Master]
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
 *       responses:
 *         200:
 *           description: Employee deleted successfully
 *         401:
 *           description: Unauthorized
 * 
 *   /employee/active-inactive-employee/{id}:
 *     put:
 *       summary: Activate or deactivate employee
 *       tags: [Employee Master]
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
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/EmployeeActiveInactiveRequest'
 *       responses:
 *         200:
 *           description: Employee active status updated successfully
 *         400:
 *           description: Bad request
 *         404:
 *           description: Employee not found
 * 
 *   /employee/active-inactive-history/{id}:
 *     post:
 *       summary: Get employee active/inactive history
 *       tags: [Employee Master]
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
 *       requestBody:
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/EmployeeActiveInactiveHistorySearch'
 *       responses:
 *         200:
 *           description: Employee active/inactive history loaded successfully
 *         404:
 *           description: Employee not found
 */

const { fetchAllData , updateData, fetchById } = require("../../../../shared/helpers/masterCreator")({table: 'MST_ADM_Employee'})

router.all("*" , authService.validate);

router.post("/add-employee" , requestHandler(async (req) => {
    req.body.companyId = req.headers['company'];
    req.body.createdBy = req.user?.name || "System";
    req.body.clientId = req.user?.clientId ?? 1000;
    req.body.createdByRole = req.user?.role;
    req.body.createdById = req.user?.id;
    return employeeService.addEmployee(req.body);
}));

router.post('/search-employee', (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchAllData)(req, res, next);
});

router.put('/update-employee/:id', requestHandler(async (req) => {
    req.body.companyId = req.headers['company'];
    req.body.clientId = req.user?.clientId ?? 1000;
    req.body.updateBy = req.user?.name || "System";
    return employeeService.updateEmployee(req.body, req.params.id);
}));

router.post('/details-employee/:id',   (req, res, next) => {
    if(req.user.role !== "Super Admin"){
        req.body.clientId = req.user.clientId;
        req.body.companyId = req.headers['company'];
    }
    return requestHandler(fetchById)(req, res, next);
});

router.delete('/delete-employee/:id', requestHandler(async (req) => {
    return employeeService.deleteEmployee({
        id: req.params.id,
        clientId: req.user?.clientId ?? 1000,
        companyId: req.headers['company'],
        deletedBy: req.user?.name || "System",
        deletedById: req.user?.id || null,
        isSuperAdmin: req.user?.role === "Super Admin",
    });
}));

router.put('/active-inactive-employee/:id', requestHandler(async (req) => {
    const { isActive, reason, remark } = req.body || {};

    if (typeof isActive !== 'boolean') {
        throw AppError.badRequest('isActive must be a boolean');
    }

    if (reason !== undefined && reason !== null && typeof reason !== 'string') {
        throw AppError.badRequest('reason must be a string');
    }

    if (remark !== undefined && remark !== null && typeof remark !== 'string') {
        throw AppError.badRequest('remark must be a string');
    }

    const companyId = req.headers['company'];
    const updatedEmployee = await employeeService.setEmployeeActiveStatus(req.params.id, isActive, req.user, {
        reason,
        remark,
        companyId,
    });

    return {
        message: `Employee ${isActive ? 'activated' : 'deactivated'} successfully`,
        data: updatedEmployee,
    };
}));

router.post('/active-inactive-history/:id', requestHandler(async (req) => {
    return employeeService.getEmployeeActiveInactiveHistory(req.params.id, req.body || {}, req.user);
}));

module.exports = router;
